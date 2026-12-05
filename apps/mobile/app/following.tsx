import { communeAt } from "@lakay/db/places";
import { Redirect, router } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { CATEGORY_ICON } from "~/components/icons";
import { Body, Button, Card, EmptyState, Header, Loading, Notice, Pill, Screen, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

const TONE = { open: "red", planned: "amber", cleaned: "green", rejected: "muted" } as const;

export default function FollowedPlaces() {
  const { t, errorText } = useI18n();
  const session = authClient.useSession();
  const accountId = session.data?.user.id;
  const utils = trpc.useUtils();
  const query = trpc.following.mine.useQuery({ accountId: accountId ?? "" }, {
    enabled: Boolean(accountId), refetchOnWindowFocus: "always", refetchInterval: 30_000,
  });
  if (session.isPending) return <Loading />;
  if (!accountId) return <Redirect href={{ pathname: "/sign-in", params: { returnTo: "/following" } }} />;
  return <Screen scroll={false}>
    <FlatList data={query.data ?? []} keyExtractor={(item) => item.placeId}
      contentContainerClassName="gap-3 px-5 pb-8 pt-3" contentContainerStyle={{ width: "100%", maxWidth: 680, alignSelf: "center" }}
      showsVerticalScrollIndicator={false} refreshControl={<RefreshControl tintColor={colors.ink} refreshing={query.isRefetching} onRefresh={() => { void utils.following.invalidate(); }} />}
      ListHeaderComponent={<View className="mb-3 gap-5"><Header /><Title>{t("following.title")}</Title><Body muted>{t("following.intro")}</Body>
        {query.error ? <><Notice tone="red">{errorText(query.error)}</Notice><Button small variant="secondary" label={t("common.retry")} onPress={() => { void query.refetch(); }} /></> : null}
      </View>}
      ListEmptyComponent={query.isPending ? <Loading /> : !query.error ? <EmptyState emoji="worldMap" message={t("following.empty")} action={<Button small variant="lime" label={t("following.openMap")} onPress={() => router.push("/map")} />} /> : undefined}
      renderItem={({ item }) => {
        const Icon = CATEGORY_ICON[item.category];
        return <Pressable accessibilityRole="button" accessibilityLabel={`${t(`report.categories.${item.category}`)} · ${communeAt(item).name}`} onPress={() => router.push(`/report/${item.reportId}`)}><Card className="gap-3">
          <View className="flex-row items-center gap-3">
            <View className="h-[44px] w-[44px] items-center justify-center rounded-full bg-surface"><Icon color={colors.ink} size={22} /></View>
            <View className="flex-1 gap-1"><Text className="text-[16px] font-bold text-ink">{t(`report.categories.${item.category}`)}</Text><Text className="text-[13px] text-muted">{communeAt(item).name}</Text></View>
            <ChevronRight color={colors.muted} size={20} />
          </View>
          <Pill label={t(`reportDetail.status.${item.status}`)} tone={TONE[item.status]} />
          {item.latestKind ? <Text className="text-[14px] leading-5 text-ink">{t(`following.events.${item.latestKind}`)}</Text> : null}
          {item.updatedAt ? <Text className="text-[12px] leading-[18px] text-muted">{formatWhen(item.updatedAt)}</Text> : null}
          {item.unreadCount > 0 ? <Text className="text-[13px] font-bold text-lime-deep">{t("following.unread", { n: item.unreadCount })}</Text> : null}
        </Card></Pressable>;
      }} />
  </Screen>;
}
