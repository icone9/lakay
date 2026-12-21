import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupCampaigns, collectionPlans, collectionProviders, companyPayments, companyPickups, fundContributions, paymentAttempts } from "@lakay/db";
import { eq } from "drizzle-orm";
import { haitiDate } from "@lakay/db/recurrence";
import { createApp } from "./app";
import type { Services } from "./lib/context";
import { devPayments, type Payments } from "./lib/payments";
import { testKit, type TestKit } from "./test-kit";

let k: TestKit;
beforeEach(async () => { k = await testKit(); });
const note = "Verified against the service collection account.";

/** An accepted invoice of 1 000,01 HTG, ready to be paid by `customer`. */
async function setup() {
  const customer = await k.makeUser("Customer"), owner = await k.makeUser("Company"), admin = await k.makeUser("Admin A", "admin"), other = await k.makeUser("Other");
  await k.db.insert(collectionProviders).values({ id: "company", ownerId: owner.id, clientId: "provider-client", name: "Koleksyon", description: "Household collections", contactPhone: "+50937000001", disposalPolicy: "Declared waste destination", serviceAreas: [{ communityId: "delmas", details: "Delmas 33" }], status: "approved" });
  await k.db.insert(collectionPlans).values({ id: "plan", providerId: "company", clientId: "plan-client", name: "Weekly", description: "Weekly household collection", priceMinor: 100001, weekdays: [1, 4], windowStart: "08:00", windowEnd: "12:00", bagsPerPickup: 3, acceptedWaste: "Fatra kay", excludedWaste: "Fatra medikal", terms: "Terms for missed pickups and cancellation.", status: "published" });
  const c = k.as(customer);
  const a = await c.households.createAddress({ clientId: "address-client", label: "Lakay", contactName: "Household", contactPhone: "+50937000002", communityId: "delmas", street: "Delmas 33, kay 12", landmark: "School", instructions: "Call at gate", lat: 18.55, lng: -72.3 });
  const start = new Date(Date.parse(`${haitiDate()}T12:00:00Z`) + 2 * 86400000).toISOString().slice(0, 10);
  const request = await c.households.request({ clientId: "request-client", planId: "plan", planVersion: 1, providerVersion: 1, addressId: a.id, addressVersion: 1, startDate: start, consent: true });
  await k.as(owner).households.decide({ id: request.id, version: 1, action: "accept", note, confirmCoverage: true, confirmCapacity: true });
  const invoice = await k.as(admin).companyBilling.issue({ requestId: request.id, periodStart: start, paymentInstructions: "Use the dedicated Lakay service collection account; contact the pilot operator.", clientId: "invoice-client", note });
  const consent = async () => {
    await k.as(owner).companyBilling.acceptInvoice({ id: invoice.id, version: 1, consent: true });
    await c.companyBilling.acceptInvoice({ id: invoice.id, version: 2, consent: true });
  };
  const read = () => c.companyBilling.getInvoice({ id: invoice.id, accountId: customer.id });
  return { customer, owner, admin, other, c, invoice, request, consent, read };
}

function app(payments: Payments | undefined = k.payments) {
  const services = { db: k.db, config: { NODE_ENV: "test", APP_URL: "http://api.test", AUTH_SECRET: "test" }, auth: { api: { getSession: async () => null } }, storage: {}, notifier: k.notifier, payments } as unknown as Services;
  return createApp(() => services);
}

/** What Icone Pay posts; `amount` in HTG like the real payload. */
function webhook(body: Record<string, unknown>, signature = "valid") {
  return app().request("/api/webhooks/icone-pay", { method: "POST", headers: { "Content-Type": "application/json", "X-IconePay-Signature": signature }, body: JSON.stringify(body) });
}
const success = (attemptId: string, orderId: string, amount = 1000.01) =>
  ({ event: "payment.success", status: "successful", orderId, referenceId: `lk_${attemptId}`, action: "lakay", amount, currency: "htg" });
function confirmAtGateway(attemptId: string, orderId: string, amountMinor = 100001) {
  k.gateway.transactions.set(orderId, { status: "success", referenceId: `lk_${attemptId}`, amountMinor, currency: "htg" });
}

describe("online invoice payment through Icone Pay", () => {
  it("opens one checkout for the invoice's own customer, only once it is accepted", async () => {
    const s = await setup();
    await expect(s.c.payments.startInvoice({ invoiceId: s.invoice.id })).rejects.toThrow("billing_deadline");
    await s.consent();
    await expect(k.as(s.other).payments.startInvoice({ invoiceId: s.invoice.id })).rejects.toThrow("not_found");
    await expect(k.as(s.owner).payments.startInvoice({ invoiceId: s.invoice.id })).rejects.toThrow("not_found");
    expect((await s.read()).online).toEqual({ available: true, pending: false });

    const first = await s.c.payments.startInvoice({ invoiceId: s.invoice.id });
    expect(first.url).toBe(`https://pay.test/checkout/${first.attemptId}`);
    expect(k.gateway.checkouts[0]).toMatchObject({ attemptId: first.attemptId, amountMinor: 100001, successUrl: `http://t/pay/return/${first.attemptId}?result=success` });
    expect(k.gateway.checkouts[0]!.label).not.toMatch(/Delmas|\+509/);
    expect(await s.c.payments.startInvoice({ invoiceId: s.invoice.id })).toEqual(first);
    expect(k.gateway.checkouts).toHaveLength(1);
    expect((await s.read()).online.pending).toBe(true);

    // No manual report while the checkout is open: the same invoice must not be paid twice.
    await expect(s.c.companyBilling.reportPayment({ invoiceId: s.invoice.id, clientId: "manual-client", method: "bank", provider: "Test bank", reference: "manual-1", paidAt: Date.now() - 60000, amountMinor: 100001, note }))
      .rejects.toThrow("billing_online_pending");
  });

  it("refuses a checkout too close to the first pickup and reports a gateway refusal", async () => {
    const s = await setup();
    await s.consent();
    const startsAt = (await s.read()).windows[0]!.startsAt;
    const now = vi.spyOn(Date, "now").mockReturnValue(startsAt - 10 * 60_000);
    try { await expect(s.c.payments.startInvoice({ invoiceId: s.invoice.id })).rejects.toThrow("billing_deadline"); }
    finally { now.mockRestore(); }
    k.gateway.refuse = true;
    await expect(s.c.payments.startInvoice({ invoiceId: s.invoice.id })).rejects.toThrow("payments_unavailable");
    const [failed] = await k.db.select().from(paymentAttempts);
    expect(failed?.status).toBe("failed");
  });

  it("records, verifies and schedules a paid invoice from a confirmed webhook, once", async () => {
    const s = await setup();
    await s.consent();
    const subscription = () => s.c.companyBilling.forRequest({ requestId: s.request.id, accountId: s.customer.id });
    expect((await subscription()).open).toMatchObject({ id: s.invoice.id, status: "accepted", grossMinor: 100001 });
    const { attemptId } = await s.c.payments.startInvoice({ invoiceId: s.invoice.id });
    confirmAtGateway(attemptId, "order-1");

    expect((await webhook(success(attemptId, "order-1"))).status).toBe(200);
    expect((await webhook(success(attemptId, "order-1"))).status).toBe(200);
    const invoice = await s.read();
    expect(invoice.status).toBe("paid");
    expect(invoice.pickups).toHaveLength(invoice.windows.length);
    const rows = await k.db.select().from(companyPayments);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ method: "online", provider: "Icone Pay", reference: "order-1", status: "verified", verifiedBy: null, recordedBy: s.customer.id, amountMinor: 100001 });
    expect(await s.c.payments.attempt({ id: attemptId })).toMatchObject({ status: "paid", targetId: s.invoice.id });
    await expect(k.as(s.other).payments.attempt({ id: attemptId })).rejects.toThrow("not_found");
    await vi.waitFor(() => expect(k.sent.filter((n) => n.kind === "payment_reviewed")).toEqual([expect.objectContaining({ recipients: [s.customer.id], path: `/invoices/${s.invoice.id}` })]));
    expect(JSON.stringify(k.sent)).not.toMatch(/1000|order-1/);
    expect((await s.read()).online).toEqual({ available: false, pending: false });
    expect((await subscription()).open).toBeNull();
    expect((await subscription()).activePaid?.id ?? (await subscription()).latestPaid?.id).toBe(s.invoice.id);
  });

  it("trusts nothing unsigned, unconfirmed or not ours", async () => {
    const s = await setup();
    await s.consent();
    const { attemptId } = await s.c.payments.startInvoice({ invoiceId: s.invoice.id });

    expect((await webhook(success(attemptId, "order-1"), "forged")).status).toBe(400);
    expect((await webhook(success(attemptId, "order-1"))).status).toBe(503); // Icone Pay doesn't know it (yet): retry later
    k.gateway.transactions.set("order-1", { status: "success", referenceId: "lk_someone-else", amountMinor: 100001, currency: "htg" });
    expect((await webhook(success(attemptId, "order-1"))).status).toBe(400);
    expect((await webhook({ ...success(attemptId, "kmarkets-order"), referenceId: "checkout_123" })).status).toBe(200);
    expect(await k.db.select().from(companyPayments)).toHaveLength(0);
    expect((await s.read()).status).toBe("accepted");

    expect((await webhook({ ...success(attemptId, "order-2"), event: "payment.failed", status: "failed" })).status).toBe(200);
    expect((await s.c.payments.attempt({ id: attemptId })).status).toBe("failed");

    // A forged online row can't be inserted without its gateway attempt.
    await expect(k.db.insert(companyPayments).values({ invoiceId: s.invoice.id, recordedBy: s.customer.id, clientId: "forged", amountMinor: 100001, method: "online", provider: "Icone Pay", providerKey: "icone pay", reference: "forged-order", referenceKey: "forged order", receivedAt: new Date(), history: [] })).rejects.toThrow();
    await expect(s.c.companyBilling.reportPayment({ invoiceId: s.invoice.id, clientId: "online-claim", method: "online" as "bank", provider: "Icone Pay", reference: "order-9", paidAt: Date.now() - 60000, amountMinor: 100001, note })).rejects.toThrow();
  });

  it("keeps money that arrived but can't be applied, and tells admins and the payer", async () => {
    const s = await setup();
    await s.consent();
    const { attemptId } = await s.c.payments.startInvoice({ invoiceId: s.invoice.id });

    // Wrong amount.
    confirmAtGateway(attemptId, "order-short", 50000);
    expect((await webhook(success(attemptId, "order-short", 500))).status).toBe(200);
    expect((await s.c.payments.attempt({ id: attemptId })).status).toBe("unapplied");
    expect((await s.read()).status).toBe("accepted");
    await vi.waitFor(() => expect(k.sent.map((n) => n.kind).filter((kind) => kind.includes("payment")).sort()).toEqual(["admin_payment_unapplied", "payment_unapplied"]));

    // Paid again on the same attempt: a second order is kept too, never dropped.
    confirmAtGateway(attemptId, "order-again");
    expect((await webhook(success(attemptId, "order-again"))).status).toBe(200);
    const queue = await k.as(s.admin).payments.unapplied({});
    expect(queue.items.map((i) => i.orderId).sort()).toEqual(["order-again", "order-short"]);

    await expect(s.c.payments.markRefunded({ id: attemptId, note })).rejects.toThrow();
    await k.as(s.admin).payments.markRefunded({ id: attemptId, note: "Refunded in the Icone Pay dashboard." });
    expect((await k.as(s.admin).payments.unapplied({})).items).toHaveLength(1);
  });

  it("does not apply a payment that lands after the first pickup started", async () => {
    const s = await setup();
    await s.consent();
    const { attemptId } = await s.c.payments.startInvoice({ invoiceId: s.invoice.id });
    confirmAtGateway(attemptId, "order-late");
    const startsAt = (await s.read()).windows[0]!.startsAt;
    const now = vi.spyOn(Date, "now").mockReturnValue(startsAt + 60_000);
    try { expect((await webhook(success(attemptId, "order-late"))).status).toBe(200); }
    finally { now.mockRestore(); }
    expect((await s.c.payments.attempt({ id: attemptId })).status).toBe("unapplied");
    expect(await k.db.select().from(companyPayments)).toHaveLength(0);
    expect(await k.db.select().from(companyPickups)).toHaveLength(0);
  });

  it("hands the customer back to the app, and offers a fake checkout only in development", async () => {
    const s = await setup();
    await s.consent();
    const back = await app().request("/pay/return/abc123?result=success");
    expect(back.status).toBe(302);
    expect(back.headers.get("location")).toBe("lakay://pay/abc123?result=success");
    expect((await app().request("/pay/return/abc?result=weird")).headers.get("location")).toBe("lakay://pay/abc?result=cancel");

    const { attemptId } = await s.c.payments.startInvoice({ invoiceId: s.invoice.id });
    expect((await app().request(`/pay/dev/${attemptId}`)).status).toBe(404);

    const dev = devPayments("http://api.test");
    expect((await app(dev).request(`/pay/dev/${attemptId}`)).status).toBe(200);
    const paid = await app(dev).request(`/pay/dev/${attemptId}/success`);
    expect(paid.headers.get("location")).toBe(`/pay/return/${attemptId}?result=success`);
    expect((await s.read()).status).toBe("paid");
    // The development gateway has no webhook endpoint.
    expect((await app(dev).request("/api/webhooks/icone-pay", { method: "POST", body: "{}" })).status).toBe(404);
  });
});

describe("online donations through Icone Pay", () => {
  async function campaignSetup() {
    const owner = await k.makeUser("owner"), admin = await k.makeUser("admin", "admin"), donor = await k.makeUser("donor");
    const team = await k.as(owner).teams.create({ name: "Ekip Delmas", communityId: "delmas", clientId: "funds-team" });
    const cleanup = await k.as(owner).cleanups.create({ teamId: team.id, title: "Netwaye mache a", lat: 18.54, lng: -72.3, startsAt: Date.now() + 60000 });
    const campaign = await k.as(owner).campaigns.create({ cleanupId: cleanup.id, title: "Kanpay tès la", description: "Yon kanpay pou travay verifye.", completionCriteria: "Foto anvan/apre ak prèv fatra yo ale.", budget: [{ category: "compensation", label: "Travay ekip la", amountMinor: 200000, recipient: "Ekip Delmas" }] });
    await k.as(owner).campaigns.submit({ ...campaign, version: 1 });
    return { owner, admin, donor, campaign, approve: () => k.as(admin).campaigns.review({ ...campaign, version: 2, decision: "approved", note: "Bidjè a rezonab." }) };
  }

  it("records a donation to an approved campaign's fund and thanks the donor", async () => {
    const s = await campaignSetup();
    const d = k.as(s.donor);
    await expect(d.payments.startContribution({ campaignId: s.campaign.id, amountMinor: 50000, donorName: "Mari" })).rejects.toThrow("fund_campaign_required");
    await s.approve();
    await expect(d.payments.startContribution({ campaignId: s.campaign.id, amountMinor: 4999, donorName: "" })).rejects.toThrow();
    const { attemptId } = await d.payments.startContribution({ campaignId: s.campaign.id, amountMinor: 50000, donorName: "  Mari  " });
    expect(k.gateway.checkouts.at(-1)).toMatchObject({ amountMinor: 50000, label: "Lakay: Kanpay tès la" });

    confirmAtGateway(attemptId, "gift-1", 50000);
    expect((await webhook(success(attemptId, "gift-1", 500))).status).toBe(200);
    expect((await webhook(success(attemptId, "gift-1", 500))).status).toBe(200);
    const rows = await k.db.select().from(fundContributions);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ campaignId: s.campaign.id, recordedBy: s.donor.id, amountMinor: 50000, donorName: "Mari", method: "online", reference: "gift-1", status: "recorded" });
    expect((await k.as(null).funds.publicBalance({ campaignId: s.campaign.id })).receivedMinor).toBe(50000);
    expect((await d.payments.attempt({ id: attemptId })).status).toBe("paid");
    await vi.waitFor(() => {
      expect(k.sent.find((n) => n.kind === "contribution_thanks")?.recipients).toEqual([s.donor.id]);
      expect(k.sent.find((n) => n.kind === "contribution_received")?.recipients).toEqual([s.owner.id]);
    });
    expect(JSON.stringify(k.sent.filter((n) => n.kind.startsWith("contribution")))).not.toMatch(/500|Mari|gift-1/);
  });

  it("takes donations for Lakay operations, and can't forge an online donation", async () => {
    const s = await campaignSetup();
    const { attemptId } = await k.as(s.donor).payments.startContribution({ campaignId: null, amountMinor: 10000 });
    confirmAtGateway(attemptId, "gift-ops", 10000);
    expect((await webhook(success(attemptId, "gift-ops", 100))).status).toBe(200);
    expect(await k.db.select().from(fundContributions)).toEqual([expect.objectContaining({ campaignId: null, donorName: "", amountMinor: 10000 })]);
    await expect(k.db.insert(fundContributions).values({ campaignId: null, recordedBy: s.donor.id, clientId: "forged-gift", amountMinor: 10000, method: "online", provider: "Icone Pay", providerKey: "icone pay", reference: "forged", referenceKey: "forged", receivedAt: new Date(), history: [] })).rejects.toThrow();
  });

  it("keeps a donation whose campaign closed before the money landed", async () => {
    const s = await campaignSetup();
    await s.approve();
    const { attemptId } = await k.as(s.donor).payments.startContribution({ campaignId: s.campaign.id, amountMinor: 20000 });
    await k.db.update(cleanupCampaigns).set({ status: "withdrawn" }).where(eq(cleanupCampaigns.id, s.campaign.id));
    confirmAtGateway(attemptId, "gift-late", 20000);
    expect((await webhook(success(attemptId, "gift-late", 200))).status).toBe(200);
    expect(await k.db.select().from(fundContributions)).toHaveLength(0);
    expect((await k.as(s.admin).payments.unapplied({})).items).toEqual([expect.objectContaining({ purpose: "contribution", orderId: "gift-late", note: "not_payable" })]);
  });
});
