import { cleanups, gatewayPayouts, manualPayouts, users } from "@lakay/db";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import type { Services } from "./lib/context";
import { normalizeMsisdn } from "./services/payouts";
import { testKit, type TestKit } from "./test-kit";

let k: TestKit;
beforeEach(async () => { k = await testKit(); });

/** A reserved campaign payout of 600 HTG to `owner`, ready to send. */
async function setup() {
  const owner = await k.makeUser("owner"), admin = await k.makeUser("admin", "admin"), adminB = await k.makeUser("adminB", "admin"), other = await k.makeUser("other");
  const team = await k.as(owner).teams.create({ name: "Ekip Delmas", communityId: "delmas", clientId: "funds-team" });
  const cleanup = await k.as(owner).cleanups.create({ teamId: team.id, title: "Netwaye mache a", lat: 18.54, lng: -72.3, startsAt: Date.now() + 60000 });
  const campaign = await k.as(owner).campaigns.create({ cleanupId: cleanup.id, title: "Kanpay tès la", description: "Yon kanpay pou travay verifye.", completionCriteria: "Foto anvan/apre ak prèv fatra yo ale.", budget: [{ category: "compensation", label: "Travay ekip la", amountMinor: 200000, recipient: "Ekip Delmas" }] });
  await k.as(owner).campaigns.submit({ ...campaign, version: 1 });
  await k.as(admin).campaigns.review({ ...campaign, version: 2, decision: "approved", note: "Bidjè a rezonab." });
  await k.db.update(cleanups).set({ status: "verified", beforePhotoId: await k.makePhoto(owner.id), afterPhotoId: await k.makePhoto(owner.id), disposal: "truck" }).where(eq(cleanups.id, cleanup.id));
  const claim = await k.as(owner).claims.create({ campaignId: campaign.id, budgetIndex: 0, description: "Travay ekip la fin verifye.", allocations: [{ userId: owner.id, kind: "individual", amountMinor: 200000 }] });
  await k.as(owner).claims.submit({ ...claim, version: 1 });
  await k.as(admin).claims.review({ ...claim, version: 2, decision: "approved", note: "Travay la ak montan yo verifye." });
  await k.as(admin).funds.recordContribution({ campaignId: campaign.id, clientId: "contribution-one", amountMinor: 150000, donorName: "", method: "bank", provider: "Bank lokal", reference: "IN-001", receivedAt: Date.now() - 5000, note: "Lajan resevwa deyò app la." });
  const payout = await k.as(admin).funds.reservePayout({ claimId: claim.id, recipientId: owner.id, amountMinor: 60000, clientId: "payout-one", note: "Premye pati montan apwouve a." });
  const send = (as = admin) => k.as(as).payments.sendPayout({ kind: "fund", payoutId: payout.id });
  const read = async () => (await k.db.select().from(manualPayouts).where(eq(manualPayouts.id, payout.id)))[0]!;
  /** Owner signed in with this phone, so it is already proven. */
  const provenPhone = () => k.db.update(users).set({ phoneNumber: "+50937001234", phoneNumberVerified: true }).where(eq(users.id, owner.id));
  return { owner, admin, adminB, other, payout, send, read, provenPhone };
}

function webhook(event: string) {
  const services = { db: k.db, config: { NODE_ENV: "test", APP_URL: "http://api.test", AUTH_SECRET: "test" }, auth: { api: { getSession: async () => null } }, storage: {}, notifier: k.notifier, payments: k.payments } as unknown as Services;
  return createApp(() => services).request("/api/webhooks/icone-pay", { method: "POST", headers: { "X-IconePay-Signature": "valid" }, body: JSON.stringify({ event, status: "successful", amount: 0, currency: "htg" }) });
}

describe("MonCash payout destination", () => {
  it("reads Haitian MonCash numbers only", () => {
    expect(normalizeMsisdn("3700 1234")).toBe("50937001234");
    expect(normalizeMsisdn("+509 37-00-12-34")).toBe("50937001234");
    expect(normalizeMsisdn("(509) 4700-1234")).toBe("50947001234");
    for (const bad of ["1234567", "+1 415 555 0101", "50997001234", "abcdefgh", "509370012345"]) expect(normalizeMsisdn(bad)).toBeNull();
  });

  it("confirms the sign-in phone at once, and any other number with an SMS code", async () => {
    const s = await setup();
    const me = k.as(s.owner);
    await s.provenPhone();
    expect(await me.payments.setDestination({ msisdn: "37001234" })).toEqual({ msisdn: "50937001234", confirmed: true });

    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect(await me.payments.setDestination({ msisdn: "4700 5555" })).toEqual({ msisdn: "50947005555", confirmed: false });
      expect(await me.payments.destination()).toEqual({ msisdn: "50947005555", confirmed: false, codeSent: true });
      await expect(me.payments.setDestination({ msisdn: "47005555" })).rejects.toThrow("payout_code_wait");
      const code = /se (\d{6})/.exec(String(log.mock.calls.at(-1)?.[0]))![1]!;
      const wrong = code === "000000" ? "111111" : "000000";
      await expect(me.payments.confirmDestination({ code: wrong })).rejects.toThrow("payout_code_wrong");
      expect(await me.payments.confirmDestination({ code })).toEqual({ confirmed: true });
      expect((await me.payments.destination())?.confirmed).toBe(true);
    } finally { log.mockRestore(); }
  });
});

describe("campaign payouts through MonCash", () => {
  it("sends once to a confirmed number and records the MonCash id as proof", async () => {
    const s = await setup();
    await expect(s.send()).rejects.toThrow("payout_number_missing");
    await s.provenPhone();
    await k.as(s.owner).payments.setDestination({ msisdn: "37001234" });
    await expect(s.send(s.owner)).rejects.toThrow();

    k.gateway.availableMinor = 59999;
    await expect(s.send()).rejects.toThrow("payout_balance_low");
    k.gateway.availableMinor = 1_000_000;

    const t = await s.send();
    expect(t).toMatchObject({ status: "paid", receiver: "•••• 1234", moncashTransactionId: "mc-1", amountMinor: 60000 });
    expect([...k.gateway.payouts.values()]).toEqual([expect.objectContaining({ amountMinor: 60000, receiver: "50937001234" })]);
    expect(await s.read()).toMatchObject({ status: "sent", method: "online", provider: "Icone Pay", reference: "mc-1" });
    expect(await s.send()).toMatchObject({ status: "paid" }); // never twice
    expect(k.gateway.payouts.size).toBe(1);
    await vi.waitFor(() => expect(k.sent.find((n) => n.kind === "fund_payout_sent")?.recipients).toEqual([s.owner.id]));
    expect(await k.as(s.owner).payments.transfer({ kind: "fund", payoutId: s.payout.id })).toMatchObject({ status: "paid" });
    await expect(k.as(s.other).payments.transfer({ kind: "fund", payoutId: s.payout.id })).rejects.toThrow("not_found");
    // The recipient still confirms receipt, as with a manual transfer.
    await k.as(s.owner).funds.respond({ id: s.payout.id, version: (await s.read()).version, decision: "confirmed" });
  });

  it("waits for Icone Pay, locks the payout meanwhile, and settles from the webhook", async () => {
    const s = await setup();
    await s.provenPhone();
    await k.as(s.owner).payments.setDestination({ msisdn: "37001234" });
    k.gateway.transferAs = "processing";
    expect(await s.send()).toMatchObject({ status: "processing" });
    const draft = await s.read();
    expect(draft.status).toBe("draft");
    await expect(k.as(s.admin).funds.cancelPayout({ id: s.payout.id, version: draft.version, note: "Cancel while sending." })).rejects.toThrow("payout_in_progress");
    await expect(k.as(s.admin).funds.markSent({ id: s.payout.id, version: draft.version, method: "cash", provider: "Kach", reference: "CASH-1", paidAt: Date.now() - 1000, note: "Paid by hand meanwhile." })).rejects.toThrow("payout_in_progress");
    await expect(k.db.update(manualPayouts).set({ status: "cancelled", version: draft.version + 1 }).where(eq(manualPayouts.id, s.payout.id))).rejects.toThrow();

    const p = [...k.gateway.payouts.values()][0]!;
    p.status = "paid"; p.moncashTransactionId = "mc-late";
    expect((await webhook("payout.paid")).status).toBe(200);
    expect(await s.read()).toMatchObject({ status: "sent", method: "online", reference: "mc-late" });
  });

  it("reports a failed transfer to admins and allows another try", async () => {
    const s = await setup();
    await s.provenPhone();
    await k.as(s.owner).payments.setDestination({ msisdn: "37001234" });
    k.gateway.transferAs = "failed";
    expect(await s.send()).toMatchObject({ status: "failed", failureReason: "Receiver wallet not found" });
    expect((await s.read()).status).toBe("draft");
    await vi.waitFor(() => expect(k.sent.find((n) => n.kind === "admin_payout_failed")?.recipients.sort()).toEqual([s.adminB.id].sort()));
    k.gateway.transferAs = "paid";
    expect(await s.send()).toMatchObject({ status: "paid" });
    expect(await k.db.select().from(gatewayPayouts)).toHaveLength(2);
  });

  it("can't claim an online send without a paid transfer", async () => {
    const s = await setup();
    const p = await s.read();
    await expect(k.db.update(manualPayouts).set({ status: "sent", method: "online", provider: "Icone Pay", providerKey: "icone pay", reference: "fake", referenceKey: "fake", paidAt: new Date(), version: p.version + 1 }).where(eq(manualPayouts.id, s.payout.id))).rejects.toThrow();
    await expect(k.db.insert(gatewayPayouts).values({ kind: "fund", payoutId: s.payout.id, recipientId: s.owner.id, msisdn: "50937001234", amountMinor: 1, createdBy: s.admin.id })).rejects.toThrow();
  });
});
