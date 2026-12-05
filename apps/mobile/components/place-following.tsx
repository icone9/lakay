import type { PlaceUpdateKind, ReportStatus } from "@lakay/db/constants";
import { router } from "expo-router";
import { Bell, BellOff, CalendarDays, Camera, Check, ChevronRight, RotateCcw, Truck, X } from "lucide-react-native";
import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { authClient } from "~/lib/auth";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";
import { Body, Button, Card, Divider, Notice, Section, Text } from "./ui";

export function FollowingHomeLink() {
  const { t } = useI18n();
  const session = authClient.useSession();
  const accountId = session.data?.user.id;
  const query = trpc.following.summary.useQuery({ accountId: accountId ?? "" }, {
    enabled: Boolean(accountId), refetchOnWindowFocus: "always", refetchInterval: 30_000,
  });
  return <Pressable accessibilityRole="button" accessibilityLabel={t("following.title")} onPress={() => router.push("/following")}
    className="flex-row items-center gap-3 rounded-[24px] bg-card p-4 active:opacity-80">
    <View className="h-[44px] w-[44px] items-center justify-center rounded-full bg-lime-soft"><Bell color={colors.ink} size={22} /></View>
    <View className="flex-1 gap-1">
      <Text className="text-[16px] font-bold text-ink">{t("following.title")}</Text>
      {query.data ? <Text className="text-[13px] leading-5 text-muted">{query.data.unread > 0
        ? t("following.unread", { n: query.data.unread }) : t(query.data.places > 0 ? "following.upToDate" : "following.noneYet")}</Text> : null}
    </View>
    {query.isFetching && !query.data ? <ActivityIndicator color={colors.ink} /> : <ChevronRight color={colors.ink} size={20} />}
  </Pressable>;
}

export function PlaceFollowing({ report }: { report: { id: string; status: ReportStatus } }) {
  const { t, errorText } = useI18n();
  const session = authClient.useSession();
  const accountId = session.data?.user.id ?? null;
  const utils = trpc.useUtils();
  const query = trpc.following.get.useInfiniteQuery({ reportId: report.id, accountId }, {
    enabled: !session.isPending, getNextPageParam: (page) => page.nextCursor,
    refetchOnWindowFocus: "always", refetchInterval: 30_000,
  });
  const set = trpc.following.set.useMutation();
  const markRead = trpc.following.markRead.useMutation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);
  const data = query.data?.pages[0];
  const events = query.data?.pages.flatMap((page) => page.items) ?? [];

  async function run(action: () => Promise<unknown>) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError(null);
    try { await action(); await utils.following.invalidate(); }
    catch (e) { setError(errorText(e)); }
    finally { locked.current = false; setBusy(false); }
  }

  if (!data) return <Section title={t("following.timeline")}>
    {query.error ? <><Notice tone="red">{errorText(query.error)}</Notice><Button small variant="secondary" label={t("common.retry")} onPress={() => { void query.refetch(); }} /></> : <ActivityIndicator color={colors.ink} accessibilityLabel={t("common.loading")} />}
  </Section>;
  const currentCleanup = events.find((item) => item.reportId === data.current.id && item.cleanupId)?.cleanupId;
  return <View className="gap-6">
    {data.current.id !== report.id ? <View className="gap-3">
      <Notice>{t("following.latest")}</Notice>
      <Button small variant="secondary" label={t("following.viewLatest")} onPress={() => router.push(`/report/${data.current.id}`)} />
    </View> : null}
    {data.current.status === "planned" && currentCleanup ? <Button small variant="secondary" label={t("following.viewCleanup")} onPress={() => router.push(`/cleanup/${currentCleanup}`)} /> : null}
    <View className="gap-3">
      {(report.status !== "rejected" || data.following) ? <Button small
        variant={data.following ? "secondary" : "lime"} loading={busy}
        icon={data.following ? <BellOff color={colors.ink} size={18} /> : <Bell color={colors.ink} size={18} />}
        label={t(accountId ? data.following ? "following.unfollow" : "following.follow" : "following.signIn")}
        onPress={() => accountId ? void run(() => set.mutateAsync({ reportId: report.id, following: !data.following }))
          : router.push({ pathname: "/sign-in", params: { returnTo: `/report/${report.id}` } })} /> : null}
      <Body muted>{t(data.following ? "following.following" : "following.explain")}</Body>
      {error ? <Notice tone="red">{error}</Notice> : null}
    </View>
    <Section title={t("following.timeline")}>
      {data.following && data.unreadCount > 0 ? <View className="gap-2">
        <Text className="text-[14px] font-bold text-lime-deep">{t("following.unread", { n: data.unreadCount })}</Text>
        <Button small variant="secondary" disabled={busy} label={t("following.markRead")} onPress={() => { void run(() => markRead.mutateAsync({ reportId: report.id, throughSeq: data.latestSeq })); }} />
      </View> : null}
      {query.error ? <Notice tone="amber">{errorText(query.error)}</Notice> : null}
      <Card className="px-4 py-1">
        {events.map((event, i) => <View key={event.seq}>
          {i > 0 ? <Divider /> : null}
          <TimelineRow event={event} currentReportId={report.id} />
        </View>)}
      </Card>
      {query.hasNextPage ? <Button small variant="secondary" loading={query.isFetchingNextPage} label={t("following.more")} onPress={() => { void query.fetchNextPage(); }} /> : null}
    </Section>
    {data.current.id === report.id && data.current.status === "cleaned" ? <View className="gap-3">
      <Button small variant="secondary" label={t("following.returned")} onPress={() => router.push({ pathname: "/report/new", params: { previousReportId: data.current.id } })} />
      <Body muted>{t("following.returnHint")}</Body>
    </View> : null}
  </View>;
}

function TimelineRow({ event, currentReportId }: { event: {
  seq: number; kind: PlaceUpdateKind; reportId: string; cleanupId: string | null;
  cleanupTitle: string | null; createdAt: Date | string; unread: boolean;
}; currentReportId: string }) {
  const { t } = useI18n();
  const Icon = event.kind.startsWith("pickup_") ? Truck : event.kind === "reported" ? Camera
    : event.kind === "dumping_returned" ? RotateCcw : event.kind === "cleanup_verified" ? Check
    : event.kind === "cleanup_cancelled" || event.kind === "cleanup_rejected" ? X : CalendarDays;
  const positive = event.kind === "cleanup_verified" || event.kind === "pickup_collected";
  const link = event.cleanupId ? `/cleanup/${event.cleanupId}` as const : event.reportId !== currentReportId ? `/report/${event.reportId}` as const : null;
  return <Pressable accessibilityRole={link ? "button" : undefined} disabled={!link} onPress={() => { if (link) router.push(link); }} className="flex-row items-start gap-3 py-4 active:opacity-80">
    <View className={`h-[36px] w-[36px] items-center justify-center rounded-full ${positive ? "bg-primary-soft" : "bg-surface"}`}><Icon color={positive ? colors.primaryDark : colors.ink} size={18} /></View>
    <View className="flex-1 gap-1">
      {event.unread ? <Text className="text-[12px] font-bold text-lime-deep">{t("following.new")}</Text> : null}
      <Text className="text-[15px] font-bold leading-[21px] text-ink">{t(`following.events.${event.kind}`)}</Text>
      {event.cleanupTitle ? <Text className="text-[13px] leading-5 text-muted">{event.cleanupTitle}</Text> : null}
      <Text className="text-[12px] leading-[18px] text-muted">{formatWhen(event.createdAt)}</Text>
    </View>
    {link ? <ChevronRight color={colors.muted} size={17} style={{ marginTop: 8 }} /> : null}
  </Pressable>;
}
