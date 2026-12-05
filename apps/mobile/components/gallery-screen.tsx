import { DEPARTMENTS, type Department } from "@lakay/db/communities";
import { Image } from "expo-image";
import { router } from "expo-router";
import { MapPin } from "lucide-react-native";
import { Emoji, type EmojiName } from "~/components/emoji";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "~/components/text";
import { Avatar, Button, Chip, CountUp, EmptyState, Header, Headline, Notice } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { resolveMediaUrl } from "~/lib/config";
import { formatDay, formatNumber } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

/**
 * Every verified cleanup in Haiti, newest first, with the totals on top. Public: it's the
 * proof that the movement is real, for members (pride) and newcomers (is this worth it?).
 */
export function GalleryScreen({ tab = false }: { tab?: boolean }) {
  const { t, errorText } = useI18n();
  const session = authClient.useSession();
  const [department, setDepartment] = useState<Department | undefined>();

  const summary = trpc.impact.summary.useQuery({ department });
  const feed = trpc.impact.gallery.useInfiniteQuery(
    { department },
    { getNextPageParam: (last) => last.nextCursor },
  );
  const items = feed.data?.pages.flatMap((p) => p.items) ?? [];
  const s = summary.data;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={tab ? ["top"] : ["top", "bottom"]}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerClassName={`px-5 gap-4 ${tab ? "pt-5 pb-6" : "pt-3 pb-8"}`}
        contentContainerStyle={{ width: "100%", maxWidth: 720, alignSelf: "center" }}
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        refreshControl={
          <RefreshControl
            refreshing={feed.isRefetching}
            onRefresh={async () => { await Promise.all([feed.refetch(), summary.refetch()]); }}
            tintColor={colors.ink}
          />
        }
        ListHeaderComponent={
          <View className="mb-1 gap-5">
            {tab ? null : <Header />}
            <View className="gap-3">
              <Headline lead={t("gallery.lead")} accent={t("gallery.accent")} color={colors.purple} />
              <Text className="text-[15px] leading-[22px] text-muted">{t("gallery.subtitle")}</Text>
            </View>

            {summary.error ? <View className="gap-3"><Notice tone="red">{errorText(summary.error)}</Notice><Button label={t("common.retry")} variant="secondary" onPress={() => { void summary.refetch(); }} /></View> : null}
            {/* Totals */}
            {summary.error ? null : (
              <>
                <View className="gap-1 overflow-hidden rounded-[32px] bg-ink p-5">
                  <View className="flex-row items-center gap-2">
                    <Emoji name="globeShowingAmericas" size={22} />
                    <Text className="text-[13px] font-bold uppercase tracking-[1.5px] text-white/70">{department ?? t("gallery.allHaiti")}</Text>
                  </View>
                  <CountUp value={s?.cleanups ?? 0} format={formatNumber} className="font-display text-[64px] leading-[68px] text-lime" />
                  <Text className="text-[16px] font-bold text-white">{t("gallery.cleanups")}</Text>
                </View>
                <View className="flex-row flex-wrap justify-between gap-y-2.5">
                  <Total bg={colors.lime} emoji="shoppingBags" value={s?.bags ?? 0} label={t("gallery.bags")} />
                  <Total bg={colors.orange} emoji="peopleHugging" value={s?.people ?? 0} label={t("gallery.people")} />
                  <Total bg={colors.purpleShadow} emoji="roundPushpin" value={s?.communes ?? 0} label={t("gallery.communes")} light />
                  <Total bg={colors.cyan} emoji="sparkles" value={s?.hotspotsCleaned ?? 0} label={t("gallery.hotspots")} />
                </View>

              </>
            )}

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-5" className="-mr-5">
              <Chip label={t("gallery.allHaiti")} selected={!department} onPress={() => setDepartment(undefined)} />
              {DEPARTMENTS.map((d) => (
                <Chip key={d} label={d} selected={department === d} onPress={() => setDepartment(d)} />
              ))}
            </ScrollView>

            {!session.isPending && !session.data ? (
              <Button label={t("gallery.join")} onPress={() => router.replace("/sign-in")} />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          feed.isPending ? (
            <ActivityIndicator color={colors.ink} className="py-10" />
          ) : feed.error ? (
            <View className="gap-3"><Notice tone="red">{errorText(feed.error)}</Notice><Button label={t("common.retry")} variant="secondary" onPress={() => { void feed.refetch(); }} /></View>
          ) : (
            <EmptyState emoji="seedling" message={t("gallery.empty")} />
          )
        }
        ListFooterComponent={feed.isFetchingNextPage ? <ActivityIndicator color={colors.ink} className="py-6" /> : feed.error && items.length > 0 ? <Button label={t("common.retry")} variant="secondary" onPress={() => { void feed.fetchNextPage(); }} /> : undefined}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/cleanup/${item.id}`)} accessibilityRole="button" className="gap-3 rounded-[28px] bg-card p-2.5 active:opacity-90">
            <View className="flex-row flex-wrap gap-2">
              <Shot url={item.beforeUrl} label={t("cleanup.before")} tone={colors.red} />
              <Shot url={item.afterUrl} label={t("cleanup.after")} tone={colors.primary} />
            </View>
            <View className="gap-2 px-2 pb-2">
              <Text className="font-display text-[20px] leading-[26px] text-ink" numberOfLines={2}>{item.title}</Text>
              <View className="flex-row items-center gap-1">
                <MapPin color={colors.muted} size={14} />
                <Text className="flex-1 text-[13px] font-semibold text-muted" numberOfLines={1}>
                  {[item.communityName, item.department, item.verifiedAt ? formatDay(item.verifiedAt) : null].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <View className="gap-2.5 pt-1">
                <View className="flex-row items-center gap-2">
                  <Avatar name={item.organizerName} seed={item.organizerId} size={28} />
                  <Text className="flex-1 text-[13px] text-muted" numberOfLines={1}>{t("gallery.by", { name: item.organizerName || "—" })}</Text>
                </View>
                <View className="flex-row flex-wrap gap-2">
                  <Stat label={t("gallery.people_n", { n: item.people })} />
                  {item.bagsCollected ? <Stat label={t("gallery.bags_n", { n: item.bagsCollected })} /> : null}
                </View>
              </View>
            </View>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

function Total({ bg, emoji, value, label, light }: { bg: string; emoji: EmojiName; value: number; label: string; light?: boolean }) {
  return (
    <View style={{ backgroundColor: bg }} className="w-[48.7%] min-h-[116px] gap-2 rounded-[24px] p-4">
      <Emoji name={emoji} size={30} />
      <View>
        <Text className={`font-display text-[28px] leading-[30px] ${light ? "text-white" : "text-ink"}`}>{formatNumber(value)}</Text>
        <Text className={`text-[13px] font-semibold leading-[18px] ${light ? "text-white" : "text-ink"}`}>{label}</Text>
      </View>
    </View>
  );
}

function Shot({ url, label, tone }: { url: string | null; label: string; tone: string }) {
  return (
    <View className="flex-1">
      <Image source={{ uri: resolveMediaUrl(url) }} style={{ aspectRatio: 1, borderRadius: 20, backgroundColor: colors.surface }} contentFit="cover" />
      <View style={{ backgroundColor: tone }} className="absolute left-2 top-2 rounded-full px-2.5 py-0.5">
        <Text className="text-[11px] font-bold text-white">{label}</Text>
      </View>
    </View>
  );
}

function Stat({ label }: { label: string }) {
  return (
    <View className="rounded-full bg-lime-soft px-2.5 py-1">
      <Text className="text-[12px] font-bold text-lime-deep">{label}</Text>
    </View>
  );
}
