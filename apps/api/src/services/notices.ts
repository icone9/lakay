import {
  campaignClaims, cleanupCampaigns, cleanupHelpOffers, cleanupParticipants, cleanups, collectionProviders,
  collectionRequests, companyInvoices, companyPayments, companyPayouts, fundContributions, gatewayPayouts, manualPayouts, notificationCursors, paymentAttempts, teamMembers, teams, placeFollows, placeUpdates, reports, users,
  type Db, type PlaceUpdateKind,
} from "@lakay/db";
import { and, asc, eq, gt } from "drizzle-orm";
import { notify, type Notice, type NotifyContext } from "../lib/notifications";

/**
 * Notifications beyond the cleanup flow (see cleanup-notices.ts): admin review requests
 * and their decisions, help offers, billing, and followed places.
 *
 * Every function is called AFTER its write succeeded and reads the row again in the
 * background, so it describes what is really stored. Keys include the row's version, so
 * a retried request is dropped by Beeper while a later change is a new notice. Nobody is
 * notified about their own action.
 *
 * Bodies never include amounts, references or notes from money records: a lock screen
 * is not private.
 */
type Ctx = NotifyContext & { db: Db };

async function adminIds(db: Db): Promise<string[]> {
  const rows = await db.select({ id: users.id }).from(users).where(and(eq(users.role, "admin"), eq(users.banned, false)));
  return rows.map((r) => r.id);
}

/** One notice, unless there is no one left to tell. */
function one(notice: Omit<Notice, "recipients"> & { recipients: (string | null | undefined)[] }, actorId: string): Notice[] {
  const recipients = notice.recipients.filter((id): id is string => Boolean(id) && id !== actorId);
  return recipients.length ? [{ ...notice, recipients }] : [];
}

// ─── Admin review requests ─────────────────────────────────────────────────────

/** A submitted cleanup still waiting (participants may verify it before an admin does). */
export function notifyAdminsCleanupSubmitted(ctx: Ctx, cleanupId: string, actorId: string) {
  notify(ctx, async () => {
    const [c] = await ctx.db.select().from(cleanups).where(eq(cleanups.id, cleanupId));
    if (!c || c.status !== "submitted") return [];
    return one({
      kind: "admin_review_cleanup", recipients: await adminIds(ctx.db),
      title: "Yon netwayaj ap tann revizyon", body: `${c.title}: gade prèv yo si patisipan yo pa konfime.`,
      path: `/admin/review/${c.id}`, data: { cleanupId: c.id }, key: `admin-review:cleanup:${c.id}:${c.submittedAt?.getTime() ?? 0}`,
    }, actorId);
  });
}

export function notifyAdminsProviderSubmitted(ctx: Ctx, providerId: string, actorId: string) {
  notify(ctx, async () => {
    const [p] = await ctx.db.select().from(collectionProviders).where(eq(collectionProviders.id, providerId));
    if (!p || p.status !== "submitted") return [];
    return one({
      kind: "admin_review_provider", recipients: await adminIds(ctx.db),
      title: "Yon konpayi ap tann revizyon", body: `${p.name} voye pwofil li pou revizyon.`,
      path: "/admin/providers", data: { providerId: p.id }, key: `admin-review:provider:${p.id}:${p.version}`,
    }, actorId);
  });
}

export function notifyAdminsCampaignSubmitted(ctx: Ctx, campaignId: string, actorId: string) {
  notify(ctx, async () => {
    const [c] = await ctx.db.select().from(cleanupCampaigns).where(eq(cleanupCampaigns.id, campaignId));
    if (!c || c.status !== "submitted") return [];
    return one({
      kind: "admin_review_campaign", recipients: await adminIds(ctx.db),
      title: "Yon kanpay ap tann revizyon", body: `${c.title}: revize bidjè a.`,
      path: `/campaigns/${c.id}`, data: { campaignId: c.id }, key: `admin-review:campaign:${c.id}:${c.version}`,
    }, actorId);
  });
}

export function notifyAdminsClaimSubmitted(ctx: Ctx, claimId: string, actorId: string) {
  notify(ctx, async () => {
    const [c] = await ctx.db.select().from(campaignClaims).where(eq(campaignClaims.id, claimId));
    if (!c || c.status !== "submitted") return [];
    return one({
      kind: "admin_review_claim", recipients: await adminIds(ctx.db),
      title: "Yon demann depans ap tann revizyon", body: "Revize resi yo ak montan yo pou chak benefisyè.",
      path: `/claims/${c.id}`, data: { claimId: c.id }, key: `admin-review:claim:${c.id}:${c.version}`,
    }, actorId);
  });
}

export function notifyAdminsPaymentReported(ctx: Ctx, paymentId: string, actorId: string) {
  notify(ctx, async () => {
    const [p] = await ctx.db.select().from(companyPayments).where(eq(companyPayments.id, paymentId));
    if (!p || p.status !== "reported") return [];
    return one({
      kind: "admin_review_payment", recipients: await adminIds(ctx.db),
      title: "Yon peman ap tann verifikasyon", body: "Yon kliyan di li peye yon fakti. Verifye prèv la.",
      path: `/invoices/${p.invoiceId}`, data: { invoiceId: p.invoiceId }, key: `admin-review:payment:${p.id}`,
    }, actorId);
  });
}

export function notifyAdminsPayoutRequested(ctx: Ctx, payoutId: string, actorId: string) {
  notify(ctx, async () => {
    const [p] = await ctx.db.select().from(companyPayouts).where(eq(companyPayouts.id, payoutId));
    if (!p || p.status !== "requested") return [];
    return one({
      kind: "admin_review_payout", recipients: await adminIds(ctx.db),
      title: "Yon konpayi mande lajan li", body: "Gen yon demann peman pou yon konpayi ki pou revize.",
      path: `/company-payouts/${p.id}`, data: { payoutId: p.id }, key: `admin-review:payout:${p.id}`,
    }, actorId);
  });
}

// ─── Review decisions ──────────────────────────────────────────────────────────

export function notifyProviderReviewed(ctx: Ctx, providerId: string, actorId: string) {
  notify(ctx, async () => {
    const [p] = await ctx.db.select().from(collectionProviders).where(eq(collectionProviders.id, providerId));
    if (!p) return [];
    const text = {
      approved: ["Konpayi ou apwouve!", `${p.name} parèt kounye a nan lis konpayi Lakay yo.`],
      rejected: ["Konpayi ou pa apwouve", `${p.name}: gade rezon an, korije pwofil la epi voye l ankò.`],
      suspended: ["Konpayi ou sispann", `${p.name} pa parèt nan lis la pou kounye a. Gade rezon an.`],
    } as const;
    if (!(p.status in text)) return [];
    const [title, body] = text[p.status as keyof typeof text];
    return one({
      kind: "provider_reviewed", recipients: [p.ownerId], title, body,
      path: `/providers/${p.id}`, data: { providerId: p.id }, key: `provider-reviewed:${p.id}:${p.version}`,
    }, actorId);
  });
}

export function notifyCampaignReviewed(ctx: Ctx, campaignId: string, actorId: string) {
  notify(ctx, async () => {
    const [c] = await ctx.db.select().from(cleanupCampaigns).where(eq(cleanupCampaigns.id, campaignId));
    if (!c || (c.status !== "approved" && c.status !== "rejected")) return [];
    return one({
      kind: "campaign_reviewed", recipients: [c.createdBy],
      title: c.status === "approved" ? "Kanpay la apwouve!" : "Kanpay la pa apwouve",
      body: c.status === "approved" ? `${c.title}: bidjè a apwouve.` : `${c.title}: gade rezon an, korije l epi voye l ankò.`,
      path: `/campaigns/${c.id}`, data: { campaignId: c.id }, key: `campaign-reviewed:${c.id}:${c.version}`,
    }, actorId);
  });
}

export function notifyClaimReviewed(ctx: Ctx, claimId: string, actorId: string) {
  notify(ctx, async () => {
    const [c] = await ctx.db.select().from(campaignClaims).where(eq(campaignClaims.id, claimId));
    if (!c || (c.status !== "approved" && c.status !== "rejected")) return [];
    return one({
      kind: "claim_reviewed", recipients: [c.createdBy],
      title: c.status === "approved" ? "Demann depans lan apwouve" : "Demann depans lan pa apwouve",
      body: c.status === "approved" ? "Peman yo ka prepare kounye a." : "Gade rezon an, korije demann lan epi voye l ankò.",
      path: `/claims/${c.id}`, data: { claimId: c.id }, key: `claim-reviewed:${c.id}:${c.version}`,
    }, actorId);
  });
}

// ─── Help offers ───────────────────────────────────────────────────────────────

const HELP = { time: "tan li", bags: "sak", gloves: "gan", tools: "zouti", transport: "transpò" } as const;

/** Someone offered help: the organizer decides. */
export function notifyOfferSaved(ctx: Ctx, offerId: string, actorId: string) {
  notify(ctx, async () => {
    const [o] = await ctx.db.select().from(cleanupHelpOffers).where(eq(cleanupHelpOffers.id, offerId));
    if (!o || o.status !== "offered") return [];
    const [c] = await ctx.db.select().from(cleanups).where(eq(cleanups.id, o.cleanupId));
    if (!c) return [];
    return one({
      kind: "offer_new", recipients: [c.organizerId],
      title: "Yon moun ofri èd", body: `${c.title}: yon vwazen ofri ${HELP[o.kind]}. Aksepte oswa refize l.`,
      path: `/cleanup/${c.id}`, data: { cleanupId: c.id }, key: `offer-new:${o.id}:${o.version}`,
    }, actorId);
  });
}

/** The organizer accepted or declined it: the person who offered. */
export function notifyOfferReviewed(ctx: Ctx, offerId: string, actorId: string) {
  notify(ctx, async () => {
    const [o] = await ctx.db.select().from(cleanupHelpOffers).where(eq(cleanupHelpOffers.id, offerId));
    if (!o || (o.status !== "accepted" && o.status !== "declined")) return [];
    const [c] = await ctx.db.select().from(cleanups).where(eq(cleanups.id, o.cleanupId));
    if (!c) return [];
    return one({
      kind: "offer_reviewed", recipients: [o.userId],
      title: o.status === "accepted" ? "Òganizatè a aksepte èd ou" : "Òganizatè a pa bezwen èd sa a",
      body: o.status === "accepted" ? `${c.title}: mèsi! Gade detay yo nan netwayaj la.` : `${c.title}: mèsi pou ofri ${HELP[o.kind]}.`,
      path: `/cleanup/${c.id}`, data: { cleanupId: c.id }, key: `offer-reviewed:${o.id}:${o.version}`,
    }, actorId);
  });
}

// ─── Billing ───────────────────────────────────────────────────────────────────

/** Issued (the company confirms first), then company-accepted (the customer confirms). */
export function notifyInvoiceChanged(ctx: Ctx, invoiceId: string, actorId: string) {
  notify(ctx, async () => {
    const [i] = await ctx.db.select().from(companyInvoices).where(eq(companyInvoices.id, invoiceId));
    if (!i) return [];
    const base = { path: `/invoices/${i.id}` as const, data: { invoiceId: i.id }, key: `invoice:${i.id}:${i.version}` };
    if (i.status === "issued") {
      const [p] = await ctx.db.select({ ownerId: collectionProviders.ownerId }).from(collectionProviders).where(eq(collectionProviders.id, i.providerId));
      return one({ ...base, kind: "invoice_issued", recipients: [p?.ownerId],
        title: "Nouvo fakti pou konfime", body: "Lakay prepare yon fakti pou yon kliyan. Konfime orè a ak pri a." }, actorId);
    }
    if (i.status === "company_accepted") {
      return one({ ...base, kind: "invoice_ready", recipients: [i.customerId],
        title: "Fakti ou pare", body: "Konpayi a konfime sèvis la. Gade fakti a epi konfime l pou ou ka peye." }, actorId);
    }
    return [];
  });
}

export function notifyPaymentReviewed(ctx: Ctx, paymentId: string, actorId: string) {
  notify(ctx, async () => {
    const [p] = await ctx.db.select().from(companyPayments).where(eq(companyPayments.id, paymentId));
    if (!p || (p.status !== "verified" && p.status !== "rejected")) return [];
    return one({
      kind: "payment_reviewed", recipients: [p.recordedBy],
      title: p.status === "verified" ? "Peman ou verifye" : "Nou pa t ka verifye peman ou",
      body: p.status === "verified" ? "Mèsi! Ranmasaj yo pwograme." : "Gade rezon an nan fakti a, epi kontakte nou si sa pa kòrèk.",
      path: `/invoices/${p.invoiceId}`, data: { invoiceId: p.invoiceId }, key: `payment-reviewed:${p.id}:${p.version}`,
    }, actorId);
  });
}

/** Online money arrived but its target could no longer take it: an admin must refund it. */
export function notifyAdminsPaymentUnapplied(ctx: Ctx, attemptId: string) {
  notify(ctx, async () => {
    const [a] = await ctx.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, attemptId));
    if (!a || a.status !== "unapplied") return [];
    return one({
      kind: "admin_payment_unapplied", recipients: await adminIds(ctx.db),
      title: "Yon peman an liy pa t ka aplike", body: "Lajan an rive nan Icone Pay men fakti a pa t ka resevwa l. Ranbouse l oswa aplike l alamen.",
      path: a.purpose === "invoice" ? `/invoices/${a.targetId}` : "/notifications", data: { attemptId: a.id }, key: `payment-unapplied:admins:${a.id}`,
    }, a.payerId);
  });
}

export function notifyPaymentUnapplied(ctx: Ctx, attemptId: string) {
  notify(ctx, async () => {
    const [a] = await ctx.db.select().from(paymentAttempts).where(eq(paymentAttempts.id, attemptId));
    if (!a || a.status !== "unapplied") return [];
    return one({
      kind: "payment_unapplied", recipients: [a.payerId],
      title: "Nou resevwa lajan ou", body: "Men nou pa t ka aplike l kounye a. Yon administratè ap kontakte w pou ranbousman an.",
      path: a.purpose === "invoice" ? `/invoices/${a.targetId}` : "/notifications", data: { attemptId: a.id }, key: `payment-unapplied:payer:${a.id}`,
    }, "system");
  });
}

/** An online donation landed: thank the donor, and tell the campaign's organizers. */
export function notifyContributionReceived(ctx: Ctx, contributionId: string) {
  notify(ctx, async () => {
    const [f] = await ctx.db.select().from(fundContributions).where(eq(fundContributions.id, contributionId));
    if (!f || f.status !== "recorded" || f.method !== "online") return [];
    const [c] = f.campaignId ? await ctx.db.select().from(cleanupCampaigns).where(eq(cleanupCampaigns.id, f.campaignId)) : [];
    const path: `/${string}` = c ? `/campaigns/${c.id}` : "/notifications";
    const notices = one({
      kind: "contribution_thanks", recipients: [f.recordedBy],
      title: "Mèsi pou kontribisyon ou!", body: c ? `Li ale dirèkteman nan fon kanpay ${c.title}.` : "Li ede Lakay kontinye travay la.",
      path, data: c ? { campaignId: c.id } : {}, key: `contribution:thanks:${f.id}`,
    }, "system");
    if (!c) return notices;
    const [team] = await ctx.db.select().from(teams).where(eq(teams.id, c.teamId));
    const organizers = await ctx.db.select({ id: teamMembers.userId }).from(teamMembers)
      .where(and(eq(teamMembers.teamId, c.teamId), eq(teamMembers.status, "active"), eq(teamMembers.role, "organizer")));
    return [...notices, ...one({
      kind: "contribution_received", recipients: [team?.ownerId, ...organizers.map((o) => o.id)],
      title: "Yon nouvo kontribisyon", body: `Yon moun bay fon kanpay ${c.title} yon kontribisyon.`,
      path, data: { campaignId: c.id }, key: `contribution:team:${f.id}`,
    }, f.recordedBy)];
  });
}

/** A MonCash transfer failed, or left but its payout changed meanwhile: an admin must look. */
export function notifyAdminsPayoutFailed(ctx: Ctx, transferId: string) {
  notify(ctx, async () => {
    const [g] = await ctx.db.select().from(gatewayPayouts).where(eq(gatewayPayouts.id, transferId));
    if (!g || (g.status !== "failed" && g.status !== "paid")) return [];
    const left = g.status === "paid";
    return one({
      kind: "admin_payout_failed", recipients: await adminIds(ctx.db),
      title: left ? "Transfè MonCash fèt, men peman an chanje" : "Yon transfè MonCash echwe",
      body: left ? "Lajan an soti nan Icone Pay men peman an pa t ka make voye. Verifye l alamen." : "Verifye nimewo MonCash benefisyè a epi eseye ankò.",
      path: g.kind === "company" ? `/company-payouts/${g.payoutId}` : `/payouts/${g.payoutId}`,
      data: { payoutId: g.payoutId }, key: `payout-transfer:${g.id}:${g.status}`,
    }, g.createdBy);
  });
}

/** Renewal: next month's invoice is ready and agreed; the household pays it. */
export function notifyRenewalReady(ctx: Ctx, invoiceId: string) {
  notify(ctx, async () => {
    const [i] = await ctx.db.select().from(companyInvoices).where(eq(companyInvoices.id, invoiceId));
    if (!i || i.status !== "accepted") return [];
    const [p] = await ctx.db.select({ ownerId: collectionProviders.ownerId }).from(collectionProviders).where(eq(collectionProviders.id, i.providerId));
    return [
      ...one({ kind: "renewal_ready", recipients: [i.customerId], title: "Abònman ou renouvle", body: "Fakti pwochen peryòd la pare. Peye l ak MonCash anvan premye pasaj la.",
        path: `/invoices/${i.id}`, data: { invoiceId: i.id }, key: `renewal:ready:${i.id}` }, "system"),
      ...one({ kind: "renewal_issued", recipients: [p?.ownerId], title: "Yon abònman renouvle", body: "Fakti pwochen peryòd la prepare. Pasaj yo ap pwograme lè kliyan an peye.",
        path: `/invoices/${i.id}`, data: { invoiceId: i.id }, key: `renewal:issued:${i.id}` }, "system"),
    ];
  });
}

const PAUSED: Record<string, string> = {
  plan_changed: "Plan an chanje depi abònman an te kòmanse. Fè yon nouvo demann pou nouvo plan an.",
  provider_unavailable: "Konpayi an pa disponib kounye a. Lakay ap swiv sa.",
  customer_unavailable: "Kont kliyan an pa disponib kounye a.",
  no_pickups: "Pa gen pasaj ki ka pwograme pou pwochen peryòd la. Kontakte Lakay.",
};

/** Renewal couldn't happen: both sides are told why, once per reason and period. */
export function notifyRenewalPaused(ctx: Ctx, requestId: string, reason: string, periodEnd: string) {
  notify(ctx, async () => {
    const [r] = await ctx.db.select().from(collectionRequests).where(eq(collectionRequests.id, requestId));
    if (!r) return [];
    const [p] = await ctx.db.select({ ownerId: collectionProviders.ownerId }).from(collectionProviders).where(eq(collectionProviders.id, r.providerId));
    return one({
      kind: "renewal_paused", recipients: [r.customerId, p?.ownerId], title: "Abònman an pa t ka renouvle",
      body: PAUSED[reason] ?? PAUSED.no_pickups!, path: `/households/${r.id}`, data: { requestId: r.id }, key: `renewal:paused:${r.id}:${periodEnd}:${reason}`,
    }, "system");
  });
}

export function notifyCompanyPayoutChanged(ctx: Ctx, payoutId: string, actorId: string) {
  notify(ctx, async () => {
    const [p] = await ctx.db.select().from(companyPayouts).where(eq(companyPayouts.id, payoutId));
    if (!p) return [];
    const text = {
      approved: ["Demann peman ou apwouve", "Lakay ap voye lajan an epi mete prèv la."],
      rejected: ["Demann peman ou pa apwouve", "Gade rezon an nan demann lan."],
      sent: ["Lakay voye lajan ou", "Konfime ou resevwa l, oswa di nou si gen yon pwoblèm."],
    } as const;
    if (!(p.status in text)) return [];
    const [title, body] = text[p.status as keyof typeof text];
    return one({
      kind: "company_payout", recipients: [p.recipientId], title, body,
      path: `/company-payouts/${p.id}`, data: { payoutId: p.id }, key: `company-payout:${p.id}:${p.version}`,
    }, actorId);
  });
}

/** A campaign payout was recorded as sent: the recipient confirms or disputes it. */
export function notifyFundPayoutSent(ctx: Ctx, payoutId: string, actorId: string) {
  notify(ctx, async () => {
    const [p] = await ctx.db.select().from(manualPayouts).where(eq(manualPayouts.id, payoutId));
    if (!p || p.status !== "sent") return [];
    return one({
      kind: "fund_payout_sent", recipients: [p.recipientId],
      title: "Ou gen yon peman", body: "Lakay anrejistre yon peman pou ou. Konfime ou resevwa l, oswa di nou si gen yon pwoblèm.",
      path: `/payouts/${p.id}`, data: { payoutId: p.id }, key: `fund-payout:${p.id}:${p.version}`,
    }, actorId);
  });
}

// ─── Followed places ───────────────────────────────────────────────────────────

/** What followers hear about. Starting a cleanup and pickup edits are too frequent to push. */
const PLACE_TEXT: Partial<Record<PlaceUpdateKind, string>> = {
  reported: "Gen yon nouvo rapò fatra kote ou swiv la.",
  dumping_returned: "Fatra retounen kote ou swiv la.",
  cleanup_planned: "Yon netwayaj pwograme kote ou swiv la. Ou ka ofri èd.",
  cleanup_verified: "Kote ou swiv la netwaye epi verifye!",
  cleanup_cancelled: "Netwayaj ki te pwograme kote ou swiv la anile.",
  pickup_needed: "Sak yo kote ou swiv la bezwen yon moun pou ranmase yo.",
  pickup_collected: "Sak yo kote ou swiv la ranmase.",
};
const BATCH = 50;

/**
 * Tells followers about new `place_updates` rows. The rows are written by SQL triggers
 * with the state change, so instead of hooking every write, this runs after every
 * mutation (`lib/trpc.ts`) and sends what is new since `notification_cursors`.
 *
 * The cursor moves with a compare-and-set before anything is sent, so two requests
 * never send the same rows; each notice also has a per-row key. A notice that fails is
 * not retried: this is a "good to know", not a task.
 *
 * Not told: the actor; the organizer and participants of the cleanup the row is about
 * (they get the cleanup notices); for a verified cleanup, the person who reported the spot.
 */
export function notifyPlaceFollowers(ctx: Ctx, actorId: string | null) {
  notify(ctx, async () => {
    const [cursor] = await ctx.db.select().from(notificationCursors).where(eq(notificationCursors.name, "place_updates"));
    if (!cursor) return [];
    const rows = await ctx.db.select().from(placeUpdates).where(gt(placeUpdates.seq, cursor.seq)).orderBy(asc(placeUpdates.seq)).limit(BATCH);
    if (!rows.length) return [];
    const moved = await ctx.db.update(notificationCursors).set({ seq: rows.at(-1)!.seq })
      .where(and(eq(notificationCursors.name, "place_updates"), eq(notificationCursors.seq, cursor.seq)))
      .returning({ seq: notificationCursors.seq });
    if (!moved.length) return []; // Another request took these rows.

    const notices: Notice[] = [];
    for (const row of rows) {
      const body = PLACE_TEXT[row.kind];
      if (!body) continue;
      const followers = await ctx.db.select({ userId: placeFollows.userId }).from(placeFollows).where(eq(placeFollows.placeId, row.placeId));
      if (!followers.length) continue;
      const skip = new Set<string>(actorId ? [actorId] : []);
      if (row.cleanupId) {
        const [c] = await ctx.db.select({ organizerId: cleanups.organizerId }).from(cleanups).where(eq(cleanups.id, row.cleanupId));
        if (c) skip.add(c.organizerId);
        const people = await ctx.db.select({ userId: cleanupParticipants.userId }).from(cleanupParticipants).where(eq(cleanupParticipants.cleanupId, row.cleanupId));
        people.forEach((p) => skip.add(p.userId));
      }
      if (row.kind === "cleanup_verified") {
        const [r] = await ctx.db.select({ userId: reports.userId }).from(reports).where(eq(reports.id, row.reportId));
        if (r) skip.add(r.userId);
      }
      const recipients = followers.map((f) => f.userId).filter((id) => !skip.has(id));
      if (!recipients.length) continue;
      notices.push({
        kind: "place_update", recipients,
        title: row.cleanupTitle ?? "Kote ou swiv la", body,
        path: `/report/${row.reportId}`, data: { reportId: row.reportId, placeId: row.placeId, update: row.kind },
        key: `place-update:${row.seq}`,
      });
    }
    return notices;
  });
}

