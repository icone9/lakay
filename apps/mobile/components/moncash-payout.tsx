import { router } from "expo-router";
import { View } from "react-native";
import { Body, Button, Notice } from "~/components/ui";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";

const TONE = { requested: "blue", processing: "blue", paid: "green", failed: "red" } as const;
type TransferStatus = keyof typeof TONE;

/**
 * A payout's MonCash transfer (docs/ICONE_PAY_PLAN.md, phase 4). Admins send it; the
 * recipient is asked for a confirmed MonCash number while the payout waits.
 */
export function MoncashTransfer({ kind, payoutId, canSend, recipientWaiting, onChanged }: {
  kind: "company" | "fund"; payoutId: string; canSend: boolean; recipientWaiting: boolean; onChanged: () => unknown;
}) {
  const { t, errorText } = useI18n();
  const utils = trpc.useUtils();
  const transfer = trpc.payments.transfer.useQuery({ kind, payoutId });
  const destination = trpc.payments.destination.useQuery(undefined, { enabled: recipientWaiting });
  const send = trpc.payments.sendPayout.useMutation();
  const refresh = trpc.payments.refreshPayouts.useMutation();
  const g = transfer.data;
  const status = g?.status as TransferStatus | undefined;
  const after = async () => { await Promise.all([utils.payments.transfer.invalidate(), onChanged()]); };
  return <View className="gap-3">
    {g && status ? <Notice tone={TONE[status]}>{t(`billing.transfer.${status}`)} · {g.receiver}{g.moncashTransactionId ? ` · ${g.moncashTransactionId}` : ""}{status === "failed" && g.failureReason ? `\n${g.failureReason}` : ""}</Notice> : null}
    {g ? <Body muted>{formatWhen(g.updatedAt)}</Body> : null}
    {canSend && (status === "requested" || status === "processing") ? <Button small variant="ghost" label={t("billing.refreshTransfer")} loading={refresh.isPending}
      onPress={() => { void refresh.mutateAsync().then(after).catch(() => {}); }} /> : null}
    {canSend && (!g || status === "failed") ? <>
      <Button label={t("billing.sendMoncash")} variant="lime" loading={send.isPending} disabled={send.isPending}
        onPress={() => { void send.mutateAsync({ kind, payoutId }).then(after).catch(() => {}); }} />
      <Body muted>{t("billing.sendMoncashHint")}</Body>
      {send.error ? <Notice tone="red">{errorText(send.error)}</Notice> : null}
      <Body muted>{t("billing.orManualSend")}</Body>
    </> : null}
    {recipientWaiting && destination.data !== undefined && !destination.data?.confirmed ? <>
      <Notice tone="amber">{t("billing.numberMissing")}</Notice>
      <Button label={t("billing.addNumber")} variant="secondary" onPress={() => router.push("/payout-number")} />
    </> : null}
  </View>;
}
