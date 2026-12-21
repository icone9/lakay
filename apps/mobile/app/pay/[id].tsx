import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { PaymentState } from "~/components/online-payment";
import { Button, Header, Loading, Notice, Screen, Title } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { nextState, POLL_EVERY_MS, type PayState } from "~/lib/online-payment";
import { trpc } from "~/lib/trpc";

/**
 * Where `lakay://pay/{attemptId}` lands when the app was opened by the link itself
 * (the in-app browser usually catches it first). Shows what the API recorded.
 */
export default function PaymentReturn() {
  const { id, result } = useLocalSearchParams<{ id: string; result?: string }>();
  const { t, errorText } = useI18n();
  const openedAt = useRef(Date.now());
  const [state, setState] = useState<PayState>("waiting");
  const final = state !== "waiting";
  const query = trpc.payments.attempt.useQuery({ id }, { refetchInterval: final ? false : POLL_EVERY_MS, staleTime: 0 });
  useEffect(() => {
    if (query.data) setState(nextState(query.data.status, result === "success" ? "success" : "cancel", Date.now() - openedAt.current));
  }, [query.data, query.dataUpdatedAt, result]);
  const a = query.data;
  return <Screen>
    <Header />
    <Title>{t("billing.payOnline")}</Title>
    {query.error ? <Notice tone="red">{errorText(query.error)}</Notice> : !a ? <Loading /> : <PaymentState state={state} />}
    {a?.purpose === "invoice" ? <Button label={t("billing.openInvoice")} variant="secondary" onPress={() => router.replace(`/invoices/${a.targetId}`)} /> : null}
    <Button label={t("billing.back")} variant="ghost" onPress={() => router.canGoBack() ? router.back() : router.replace("/")} />
  </Screen>;
}
