import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectionPlans, collectionProviders, companyInvoices, SYSTEM_USER_ID } from "@lakay/db";
import { haitiDate } from "@lakay/db/recurrence";
import { eq } from "drizzle-orm";
import { createApp } from "./app";
import type { Services } from "./lib/context";
import { runRenewals } from "./services/renewals";
import { testKit, type TestKit } from "./test-kit";

let k: TestKit;
beforeEach(async () => { k = await testKit(); });
const note = "Verified against the service collection account.";
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

/** A household subscription whose first month is paid online. */
async function setup() {
  const customer = await k.makeUser("Customer"), owner = await k.makeUser("Company"), admin = await k.makeUser("Admin A", "admin"), other = await k.makeUser("Other");
  await k.db.insert(collectionProviders).values({ id: "company", ownerId: owner.id, clientId: "provider-client", name: "Koleksyon", description: "Household collections", contactPhone: "+50937000001", disposalPolicy: "Declared waste destination", serviceAreas: [{ communityId: "delmas", details: "Delmas 33" }], status: "approved" });
  await k.db.insert(collectionPlans).values({ id: "plan", providerId: "company", clientId: "plan-client", name: "Weekly", description: "Weekly household collection", priceMinor: 100001, weekdays: [1, 4], windowStart: "08:00", windowEnd: "12:00", bagsPerPickup: 3, acceptedWaste: "Fatra kay", excludedWaste: "Fatra medikal", terms: "Terms for missed pickups and cancellation.", status: "published" });
  const c = k.as(customer), o = k.as(owner);
  const a = await c.households.createAddress({ clientId: "address-client", label: "Lakay", contactName: "Household", contactPhone: "+50937000002", communityId: "delmas", street: "Delmas 33, kay 12", landmark: "School", instructions: "Call at gate", lat: 18.55, lng: -72.3 });
  const start = addDays(haitiDate(), 2);
  const request = await c.households.request({ clientId: "request-client", planId: "plan", planVersion: 1, providerVersion: 1, addressId: a.id, addressVersion: 1, startDate: start, consent: true });
  await o.households.decide({ id: request.id, version: 1, action: "accept", note, confirmCoverage: true, confirmCapacity: true });
  const invoice = await k.as(admin).companyBilling.issue({ requestId: request.id, periodStart: start, paymentInstructions: "Use the dedicated Lakay service collection account; contact the pilot operator.", clientId: "invoice-client", note });
  await o.companyBilling.acceptInvoice({ id: invoice.id, version: 1, consent: true });
  await c.companyBilling.acceptInvoice({ id: invoice.id, version: 2, consent: true });
  await payOnline(c, invoice.id);
  const first = (await k.db.select().from(companyInvoices).where(eq(companyInvoices.id, invoice.id)))[0]!;
  expect(first.status).toBe("paid");
  const ctx = { db: k.db, config: { NODE_ENV: "test", APP_URL: "http://t", AUTH_SECRET: "x" }, notifier: k.notifier, after: k.after };
  const run = (today: string) => runRenewals(ctx, today);
  const subscription = () => c.companyBilling.forRequest({ requestId: request.id, accountId: customer.id });
  return { customer, owner, admin, other, c, o, request, first, run, subscription, dueDay: addDays(first.periodEnd, -7) };
}

async function payOnline(c: ReturnType<TestKit["as"]>, invoiceId: string) {
  const { attemptId } = await c.payments.startInvoice({ invoiceId });
  const amount = (await c.payments.attempt({ id: attemptId })).amountMinor;
  k.gateway.transactions.set(`order-${attemptId}`, { status: "success", referenceId: `lk_${attemptId}`, amountMinor: amount, currency: "htg" });
  const services = { db: k.db, config: { NODE_ENV: "test", APP_URL: "http://api.test", AUTH_SECRET: "test" }, auth: { api: { getSession: async () => null } }, storage: {}, payments: k.payments } as unknown as Services;
  const res = await createApp(() => services).request("/api/webhooks/icone-pay", { method: "POST", headers: { "X-IconePay-Signature": "valid" },
    body: JSON.stringify({ event: "payment.success", status: "successful", orderId: `order-${attemptId}`, referenceId: `lk_${attemptId}`, amount: amount / 100, currency: "htg" }) });
  expect(res.status).toBe(200);
}

describe("automatic monthly renewal", () => {
  it("needs both sides' consent, given by each for themselves", async () => {
    const s = await setup();
    await expect(s.c.companyBilling.setAutoRenew({ requestId: s.request.id, on: true })).rejects.toThrow("billing_consent");
    await expect(k.as(s.other).companyBilling.setAutoRenew({ requestId: s.request.id, on: true, consent: true })).rejects.toThrow("not_found");
    expect(await s.c.companyBilling.setAutoRenew({ requestId: s.request.id, on: true, consent: true })).toEqual({ customer: true, provider: false, pausedReason: "" });
    expect(await s.run(s.dueDay)).toEqual({ renewed: 0, paused: 0 });
    await s.o.companyBilling.setAutoRenew({ requestId: s.request.id, on: true, consent: true });
    expect((await s.subscription()).autoRenew).toEqual({ customer: true, provider: true, pausedReason: "" });
  });

  it("issues next period's agreed invoice 7 days before the end, once, and it can be paid online", async () => {
    const s = await setup();
    await s.c.companyBilling.setAutoRenew({ requestId: s.request.id, on: true, consent: true });
    await s.o.companyBilling.setAutoRenew({ requestId: s.request.id, on: true, consent: true });
    expect(await s.run(addDays(s.dueDay, -1))).toEqual({ renewed: 0, paused: 0 });
    expect(await s.run(s.dueDay)).toEqual({ renewed: 1, paused: 0 });
    expect(await s.run(s.dueDay)).toEqual({ renewed: 0, paused: 0 });

    const next = (await s.subscription()).open!;
    expect(next).toMatchObject({ status: "accepted", periodStart: s.first.periodEnd, grossMinor: 100001 });
    const [row] = await k.db.select().from(companyInvoices).where(eq(companyInvoices.id, next.id));
    expect(row).toMatchObject({ createdBy: SYSTEM_USER_ID, version: 3 });
    expect(row!.history.map((h) => [h.action, h.actorId])).toEqual([["issued", "system"], ["company_accepted", "system"], ["accepted", "system"]]);
    await vi.waitFor(() => {
      expect(k.sent.find((n) => n.kind === "renewal_ready")).toMatchObject({ recipients: [s.customer.id], path: `/invoices/${next.id}` });
      expect(k.sent.find((n) => n.kind === "renewal_issued")?.recipients).toEqual([s.owner.id]);
    });
    await payOnline(s.c, next.id);
    expect((await s.subscription()).open).toBeNull();
  });

  it("stops when either side turns it off, and pauses with a reason when the plan changed", async () => {
    const s = await setup();
    await s.c.companyBilling.setAutoRenew({ requestId: s.request.id, on: true, consent: true });
    await s.o.companyBilling.setAutoRenew({ requestId: s.request.id, on: true, consent: true });
    await s.o.companyBilling.setAutoRenew({ requestId: s.request.id, on: false });
    expect(await s.run(s.dueDay)).toEqual({ renewed: 0, paused: 0 });

    await s.o.companyBilling.setAutoRenew({ requestId: s.request.id, on: true, consent: true });
    await k.db.update(collectionPlans).set({ version: 2 }).where(eq(collectionPlans.id, "plan"));
    expect(await s.run(s.dueDay)).toEqual({ renewed: 0, paused: 1 });
    expect(await s.run(s.dueDay)).toEqual({ renewed: 0, paused: 1 });
    expect((await s.subscription()).autoRenew.pausedReason).toBe("plan_changed");
    await vi.waitFor(() => expect(k.sent.filter((n) => n.kind === "renewal_paused")).toHaveLength(1));
    expect(k.sent.find((n) => n.kind === "renewal_paused")!.recipients.sort()).toEqual([s.customer.id, s.owner.id].sort());
  });
});
