import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { AdminGate } from "~/components/admin-gate";
import { Body, Button, Card, Field, Header, Loading, Notice, Screen, Text, Title } from "~/components/ui";
import { resolveMediaUrl } from "~/lib/config";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";

export default function ReviewCleanup() { return <AdminGate><Review /></AdminGate>; }

function Review() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, errorText } = useI18n();
  const utils = trpc.useUtils();
  const cleanup = trpc.cleanups.get.useQuery({ id }, { refetchOnWindowFocus: "always" });
  const approve = trpc.cleanups.adminVerify.useMutation();
  const reject = trpc.cleanups.adminReject.useMutation();
  const [decision, setDecision] = useState<"approve" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const busy = approve.isPending || reject.isPending;
  async function submit() {
    if (!decision || busy) return;
    setError(null);
    try {
      if (decision === "approve") await approve.mutateAsync({ id });
      else await reject.mutateAsync({ id, reason: reason.trim() });
      await Promise.all([utils.cleanups.invalidate(), utils.me.invalidate(), utils.leaderboard.invalidate(), utils.impact.invalidate()]);
      router.replace("/admin");
    } catch (e) { setError(errorText(e)); void cleanup.refetch(); }
  }
  const c = cleanup.data;
  return <Screen><Header /><Title>{t("admin.review")}</Title>
    {cleanup.isPending ? <Loading /> : null}
    {cleanup.error ? <><Notice tone="red">{errorText(cleanup.error)}</Notice><Button label={t("common.retry")} onPress={() => { void cleanup.refetch(); }} /></> : null}
    {c ? <>
      <Text className="font-display text-[28px] text-ink">{c.title}</Text>
      <Body muted>{c.organizerName} · {formatWhen(c.startsAt)}</Body>
      {c.description ? <Body>{c.description}</Body> : null}
      <Body>{t("admin.summary", { bags: c.bagsCollected ?? 0, people: c.participants.length, confirmed: c.confirmations })}</Body>
      <View className="flex-row flex-wrap gap-3">
        {([{ label: t("cleanup.before"), url: c.beforeUrl }, { label: t("cleanup.after"), url: c.afterUrl }]).map(({ label, url }) => <View key={label} style={{ minWidth: 220, flex: 1 }} className="gap-2">
          <Text className="text-[14px] font-bold text-ink">{label}</Text>
          {url ? <Pressable accessibilityRole="link" accessibilityLabel={t("admin.photo", { label })} onPress={() => { void Linking.openURL(resolveMediaUrl(url)!).catch(() => setError(t("admin.missingPhoto"))); }}>
            <Image source={{ uri: resolveMediaUrl(url) }} style={{ height: 240, backgroundColor: "#E8ECE6", borderRadius: 20 }} contentFit="contain" />
          </Pressable> : <Notice tone="amber">{t("admin.missingPhoto")}</Notice>}
        </View>)}
      </View>
      {c.disposal ? <Body>{c.disposalSite?.name ?? (c.disposal === "truck" ? t("disposal.wentTruck") : t("disposal.wentWaiting"))}</Body> : null}
      {c.status !== "submitted" ? <Notice>{t("admin.changed")}</Notice> : c.viewer.isOrganizer ? <Notice tone="amber">{t("admin.own")}</Notice> : <Card className="gap-3">
        {!decision ? <>
          <Button label={t("admin.approve")} disabled={!c.beforeUrl || !c.afterUrl} onPress={() => setDecision("approve")} />
          <Button label={t("admin.reject")} variant="danger" onPress={() => setDecision("reject")} />
        </> : <>
          <Body>{t(decision === "approve" ? "admin.confirmApprove" : "admin.confirmReject")}</Body>
          {decision === "reject" ? <Field label={t("admin.reason")} placeholder={t("admin.reasonHint")} value={reason} onChangeText={setReason} multiline maxLength={500} editable={!busy} /> : null}
          <Button label={t("admin.confirm")} variant={decision === "reject" ? "danger" : "primary"} loading={busy} disabled={decision === "reject" && reason.trim().length < 5} onPress={submit} />
          <Button label={t("common.cancel")} variant="ghost" disabled={busy} onPress={() => setDecision(null)} />
        </>}
        {error ? <Notice tone="red">{error}</Notice> : null}
      </Card>}
      <Button label={t("admin.back")} variant="ghost" onPress={() => router.replace("/admin")} />
    </> : null}
  </Screen>;
}
