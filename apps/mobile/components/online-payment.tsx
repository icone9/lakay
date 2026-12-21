import * as WebBrowser from "expo-web-browser";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { parseClaimAmount } from "~/components/claim-form";
import { companyMoney } from "~/components/company-billing";
import { Body, Button, Card, Field, Loading, Notice, Section, Text } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { formatWhen } from "~/lib/format";
import { isFinal, nextState, POLL_EVERY_MS, POLL_FOR_MS, RETURN_URL, returnedPayment, type PayState, type ReturnResult } from "~/lib/online-payment";
import { trpc } from "~/lib/trpc";

const REASONS = ["amount_mismatch", "not_payable", "duplicate_order", "purpose_unavailable"] as const;
const reason = (note: string) => REASONS.find((r) => r === note) ?? "purpose_unavailable";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Opens an Icone Pay checkout in the in-app browser, then asks the API what the webhook
 * recorded. `onSettled` refreshes the screen (invoice, subscription) once it knows.
 */
export function useOnlinePayment(onSettled?: () => unknown) {
  const { errorText } = useI18n();
  const utils = trpc.useUtils();
  const [state, setState] = useState<PayState>("idle");
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  async function watch(attemptId: string, returned: ReturnResult | null) {
    const startedAt = Date.now();
    setState("waiting");
    for (;;) {
      let next: PayState;
      try {
        const a = await utils.payments.attempt.fetch({ id: attemptId }, { staleTime: 0 });
        next = nextState(a.status, returned, Date.now() - startedAt);
      } catch {
        next = Date.now() - startedAt >= POLL_FOR_MS ? "timeout" : "waiting";
      }
      if (!alive.current) return;
      if (isFinal(next)) { setState(next); await onSettled?.(); return; }
      await sleep(POLL_EVERY_MS);
    }
  }

  async function pay(start: () => Promise<{ attemptId: string; url: string }>) {
    setError(null);
    setState("opening");
    let attempt: { attemptId: string; url: string };
    try { attempt = await start(); }
    catch (e) { if (alive.current) { setError(errorText(e)); setState("idle"); } return; }
    const res = await WebBrowser.openAuthSessionAsync(attempt.url, RETURN_URL);
    // Closing the browser without coming back counts as a cancel: the API still has
    // the last word, and the invoice updates itself if MonCash confirms later.
    const returned = res.type === "success" ? returnedPayment(res.url)?.result ?? "cancel" : "cancel";
    await watch(attempt.attemptId, returned);
  }

  return { state, error, pay, watch, reset: () => { setState("idle"); setError(null); }, busy: state === "opening" || state === "waiting" };
}

const TONE: Record<PayState, "green" | "red" | "amber" | "blue"> = {
  idle: "blue", opening: "blue", waiting: "blue", paid: "green", unapplied: "amber", failed: "red", cancelled: "amber", timeout: "amber",
};

export function PaymentState({ state, gift = false }: { state: PayState; gift?: boolean }) {
  const { t } = useI18n();
  if (state === "idle") return null;
  return <Notice tone={TONE[state]}>{gift ? t(`funds.gift.${state}`) : t(`billing.pay.${state}`)}</Notice>;
}

/**
 * A donation through Icone Pay: to an approved campaign's fund, or to Lakay operations
 * (`campaignId` null). Signed-out visitors are sent to sign in first.
 */
export function GiveOnline({ campaignId, signedIn, returnTo, onSettled }: { campaignId: string | null; signedIn: boolean; returnTo: string; onSettled?: () => unknown }) {
  const { t } = useI18n();
  const start = trpc.payments.startContribution.useMutation();
  const payment = useOnlinePayment(onSettled);
  const [amount, setAmount] = useState(""), [name, setName] = useState("");
  if (!signedIn) return <Button label={t("funds.giveSignIn")} variant="lime" onPress={() => router.push({ pathname: "/sign-in", params: { returnTo } })} />;
  const minor = parseClaimAmount(amount), valid = Number.isInteger(minor) && minor >= 5_000 && minor <= 100_000_000;
  if (payment.state === "paid") return <View className="gap-3"><PaymentState state="paid" gift /><Button small label={t("funds.giveAgain")} variant="ghost" onPress={() => { setAmount(""); payment.reset(); }} /></View>;
  return <View className="gap-3">
    <Field label={t("funds.giveAmount")} value={amount} keyboardType="decimal-pad" maxLength={10} editable={!payment.busy} onChangeText={setAmount} />
    <Field label={t("funds.giveName")} value={name} maxLength={80} editable={!payment.busy} onChangeText={setName} />
    <Body muted>{t("funds.giveAnonymous")}</Body>
    <PaymentState state={payment.state} gift />
    {payment.error ? <Notice tone="red">{payment.error}</Notice> : null}
    <Button label={t("funds.givePay")} variant="lime" loading={payment.busy} disabled={!valid || payment.busy}
      onPress={() => { void payment.pay(() => start.mutateAsync({ campaignId, amountMinor: minor, donorName: name.trim() })); }} />
    <Body muted>{t("billing.payOnlineHint")}</Body>
  </View>;
}

/** The "Peye ak MonCash" button for one invoice, with what happened after. */
export function PayInvoiceOnline({ invoiceId, pending, onSettled }: { invoiceId: string; pending?: boolean; onSettled?: () => unknown }) {
  const { t } = useI18n();
  const start = trpc.payments.startInvoice.useMutation();
  const payment = useOnlinePayment(onSettled);
  const done = payment.state === "paid" || payment.state === "unapplied";
  return <View className="gap-3">
    {pending && payment.state === "idle" ? <Notice tone="amber">{t("billing.pendingOnline")}</Notice> : null}
    <PaymentState state={payment.state} />
    {payment.error ? <Notice tone="red">{payment.error}</Notice> : null}
    {!done ? <Button label={payment.state === "failed" || payment.state === "cancelled" ? t("billing.payAgain") : t("billing.payOnline")} variant="lime"
      loading={payment.busy} disabled={payment.busy}
      onPress={() => { void payment.pay(() => start.mutateAsync({ invoiceId })); }} /> : null}
    {!done ? <Body muted>{t("billing.payOnlineHint")}</Body> : null}
  </View>;
}

/** Admin: online money that arrived but could not be applied, to refund in Icone Pay. */
export function UnappliedPayments() {
  const { t, errorText } = useI18n();
  const utils = trpc.useUtils();
  const query = trpc.payments.unapplied.useInfiniteQuery({}, { getNextPageParam: (p) => p.nextCursor ?? undefined });
  const refund = trpc.payments.markRefunded.useMutation();
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  return <Section title={t("billing.unapplied")}>
    <Body muted>{t("billing.unappliedHint")}</Body>
    {query.error ? <Notice tone="red">{errorText(query.error)}</Notice> : null}
    {query.isPending ? <Loading /> : null}
    {!query.isPending && !items.length ? <Body muted>{t("billing.noUnapplied")}</Body> : null}
    {items.map((a) => <Card key={a.id} className="gap-2">
      <Text className="text-[18px] font-bold text-ink">{companyMoney(a.amountMinor)} · {t(`billing.reason.${reason(a.note)}`)}</Text>
      <Body>{t("billing.order")}: {a.orderId}</Body>
      <Body muted>{formatWhen(a.updatedAt)}</Body>
      {a.purpose === "invoice" ? <Button small label={t("billing.openInvoice")} variant="secondary" onPress={() => router.push(`/invoices/${a.targetId}`)} /> : null}
      {open === a.id ? <>
        <Field label={t("billing.note")} value={note} multiline maxLength={700} editable={!refund.isPending} onChangeText={setNote} />
        {refund.error ? <Notice tone="red">{errorText(refund.error)}</Notice> : null}
        <Button label={t("billing.confirm")} loading={refund.isPending} disabled={note.trim().length < 10}
          onPress={() => { void refund.mutateAsync({ id: a.id, note }).then(() => { setOpen(null); setNote(""); return utils.payments.unapplied.invalidate(); }).catch(() => {}); }} />
        <Button label={t("billing.back")} variant="ghost" disabled={refund.isPending} onPress={() => setOpen(null)} />
      </> : <Button small label={t("billing.markRefunded")} variant="ghost" onPress={() => { setOpen(a.id); setNote(""); refund.reset(); }} />}
    </Card>)}
    {query.hasNextPage ? <Button small label={t("teams.more")} loading={query.isFetchingNextPage} onPress={() => { void query.fetchNextPage(); }} /> : null}
  </Section>;
}
