import { Redirect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Linking, Pressable, RefreshControl, View } from "react-native";
import { Body, Button, Card, EmptyState, Header, Loading, Notice, Screen, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { openNotification, useNotificationsInbox } from "~/lib/notifications-inbox";
import { pushPermission, requestPushPermission, type PushPermission } from "~/lib/push";
import { colors } from "~/lib/theme";

export default function NotificationsScreen() {
  const { t } = useI18n();
  const session = authClient.useSession();
  const { inbox, status, retry } = useNotificationsInbox();

  if (session.isPending) return <Loading />;
  if (!session.data) return <Redirect href={{ pathname: "/sign-in", params: { returnTo: "/notifications" } }} />;

  const message =
    status === "unconfigured" || status === "unavailable" ? <Notice tone="blue">{t("notifications.unavailable")}</Notice>
    : status === "failed" ? <><Notice tone="red">{t("notifications.failed")}</Notice><Button small variant="secondary" label={t("common.retry")} onPress={retry} /></>
    : null;

  return <Screen scroll={false}>
    <FlatList
      data={inbox?.items ?? []}
      keyExtractor={(item) => item._id}
      contentContainerClassName="gap-3 px-5 pb-8 pt-3"
      contentContainerStyle={{ width: "100%", maxWidth: 680, alignSelf: "center" }}
      showsVerticalScrollIndicator={false}
      refreshControl={inbox ? <RefreshControl tintColor={colors.ink} refreshing={inbox.refreshing} onRefresh={() => { void inbox.refresh(); }} /> : undefined}
      onEndReached={() => { if (inbox?.hasMore && !inbox.loadingMore) void inbox.loadMore(); }}
      ListHeaderComponent={<View className="mb-3 gap-5">
        <Header right={inbox && inbox.unreadCount > 0
          ? <Button small variant="ghost" label={t("notifications.markAllRead")} onPress={() => { void inbox.markAllRead(); }} />
          : undefined} />
        <Title>{t("notifications.title")}</Title>
        <PushPermissionRow />
        {message}
      </View>}
      ListEmptyComponent={status === "loading" || (status === "ready" && (!inbox || inbox.loading))
        ? <Loading />
        : status === "ready" ? <EmptyState emoji="megaphone" message={t("notifications.empty")} /> : undefined}
      renderItem={({ item }) => {
        const unread = !item.readAt;
        return <Pressable accessibilityRole="button" accessibilityLabel={item.title ?? item.body}
          onPress={() => { if (unread) void inbox?.markRead(item._id); openNotification(item.metadata); }}>
          <Card className={`gap-1.5 ${unread ? "" : "opacity-70"}`}>
            <View className="flex-row items-start gap-3">
              <View className="mt-[7px] h-[10px] w-[10px] rounded-full" style={{ backgroundColor: unread ? colors.pink : "transparent" }} />
              <View className="flex-1 gap-1">
                {item.title ? <Text className="text-[16px] font-bold text-ink">{item.title}</Text> : null}
                <Text className="text-[14px] leading-5 text-ink">{item.body}</Text>
                <Text className="text-[12px] leading-[18px] text-muted">{formatWhen(item.createdAt)}</Text>
              </View>
            </View>
          </Card>
        </Pressable>;
      }}
      ListFooterComponent={inbox?.loadingMore ? <Loading /> : undefined}
    />
  </Screen>;
}

/** Offers to turn push on, from a tap (Android 13+ asks with a system prompt). */
function PushPermissionRow() {
  const { t } = useI18n();
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [busy, setBusy] = useState(false);
  const check = useCallback(() => { void pushPermission().then(setPermission).catch(() => undefined); }, []);
  useEffect(check, [check]);
  if (!permission || permission === "granted" || permission === "unsupported") return null;
  if (permission === "denied") {
    return <Card className="gap-3"><Body>{t("notifications.pushDenied")}</Body>
      <Button small variant="secondary" label={t("notifications.settings")} onPress={() => { void Linking.openSettings(); }} /></Card>;
  }
  return <Card className="gap-3"><Body>{t("notifications.pushOff")}</Body>
    <Button small variant="lime" label={t("notifications.pushEnable")} loading={busy}
      onPress={async () => {
        setBusy(true);
        try { setPermission(await requestPushPermission()); } finally { setBusy(false); }
      }} /></Card>;
}
