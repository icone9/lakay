import { DEPARTMENTS, type Department } from "@lakay/db/communities";
import { Image } from "expo-image";
import { router } from "expo-router";
import { MapPin, ShoppingBag, Sparkles, Users } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "~/components/text";
import { Avatar, Button, Chip, Header, Notice } from "~/components/ui";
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
  const { t } = useI18n();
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
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerClassName={`px-5 pb-12 gap-4 ${tab ? "pt-5" : "pt-3"}`}
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        refreshControl={
          <RefreshControl
            refreshing={feed.isRefetching}
            onRefresh={() => Promise.all([feed.refetch(), summary.refetch()])}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View className="mb-1 gap-5">
            {tab ? null : <Header />}
            <View className="gap-2">
              <Text className="text-[30px] font-extrabold leading-9 tracking-tight text-ink">{t("gallery.title")}</Text>
              <Text className="text-[15px] leading-[22px] text-muted">{t("gallery.subtitle")}</Text>
            </View>

            {/* Totals */}
            <View className="gap-5 rounded-3xl bg-primary-dark p-5">
              <View>
                <Text className="text-[13px] font-bold uppercase tracking-widest text-white/60">
                  {department ?? t("gallery.allHaiti")}
                </Text>
                <Text className="text-[56px] font-extrabold leading-[62px] tracking-tight text-white">
                  {formatNumber(s?.cleanups ?? 0)}
                </Text>
                <Text className="text-base font-bold text-gold">{t("gallery.cleanups")}</Text>
              </View>
              <View className="flex-row flex-wrap gap-y-4">
                <Total icon={<ShoppingBag color={colors.gold} size={18} />} value={s?.bags ?? 0} label={t("gallery.bags")} />
                <Total icon={<Users color={colors.gold} size={18} />} value={s?.people ?? 0} label={t("gallery.people")} />
                <Total icon={<MapPin color={colors.gold} size={18} />} value={s?.communes ?? 0} label={t("gallery.communes")} />
                <Total icon={<Sparkles color={colors.gold} size={18} />} value={s?.hotspotsCleaned ?? 0} label={t("gallery.hotspots")} />
              </View>
            </View>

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
            <ActivityIndicator color={colors.primary} className="py-10" />
          ) : (
            <Notice tone="muted">{t("gallery.empty")}</Notice>
          )
        }
        ListFooterComponent={feed.isFetchingNextPage ? <ActivityIndicator color={colors.primary} className="py-6" /> : null}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/cleanup/${item.id}`)} className="gap-3 rounded-3xl bg-card p-2.5 active:opacity-90">
            <View className="flex-row gap-1.5">
              <Shot url={item.beforeUrl} label={t("cleanup.before")} tone={colors.red} />
              <Shot url={item.afterUrl} label={t("cleanup.after")} tone={colors.primary} />
            </View>
            <View className="gap-2 px-2 pb-2">
              <Text className="text-[17px] font-extrabold text-ink" numberOfLines={1}>{item.title}</Text>
              <View className="flex-row items-center gap-1">
                <MapPin color={colors.muted} size={14} />
                <Text className="flex-1 text-[13px] font-semibold text-muted" numberOfLines={1}>
                  {[item.communityName, item.department, item.verifiedAt ? formatDay(item.verifiedAt) : null].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <View className="flex-row items-center justify-between pt-1">
                <View className="flex-row items-center gap-2">
                  <Avatar name={item.organizerName} seed={item.organizerId} size={28} />
                  <Text className="text-[13px] text-muted" numberOfLines={1}>{t("gallery.by", { name: item.organizerName || "—" })}</Text>
                </View>
                <View className="flex-row gap-1.5">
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

function Total({ icon, value, label }: { icon: React.ReactNode; value: number; label: string }) {
  return (
    <View className="w-1/2 gap-1 pr-3">
      <View className="flex-row items-center gap-2">
        {icon}
        <Text className="text-[22px] font-extrabold text-white">{formatNumber(value)}</Text>
      </View>
      <Text className="text-[12px] font-semibold leading-4 text-white/70">{label}</Text>
    </View>
  );
}

function Shot({ url, label, tone }: { url: string | null; label: string; tone: string }) {
  return (
    <View className="flex-1">
      <Image source={{ uri: resolveMediaUrl(url) }} style={{ height: 170, borderRadius: 18, backgroundColor: colors.border }} contentFit="cover" />
      <View style={{ backgroundColor: tone }} className="absolute left-2 top-2 rounded-full px-2.5 py-0.5">
        <Text className="text-[11px] font-bold text-white">{label}</Text>
      </View>
    </View>
  );
}

function Stat({ label }: { label: string }) {
  return (
    <View className="rounded-full bg-primary-soft px-2.5 py-1">
      <Text className="text-[12px] font-bold text-primary-dark">{label}</Text>
    </View>
  );
}
