import { communeAt } from "@lakay/db/places";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { CalendarDays, ChevronLeft, MapPin, User } from "lucide-react-native";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PlaceFollowing } from "~/components/place-following";
import { CATEGORY_ICON } from "~/components/icons";
import { Text } from "~/components/text";
import { Button, Card, Divider, IconTile, Loading, Notice, Pill, Row } from "~/components/ui";
import { resolveMediaUrl } from "~/lib/config";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

const TONE = { open: "red", planned: "amber", cleaned: "green", rejected: "muted" } as const;

export default function ReportDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, errorText } = useI18n();
  const utils = trpc.useUtils();
  const report = trpc.reports.get.useQuery({ id }, { refetchOnWindowFocus: "always", refetchInterval: 30_000 });

  if (report.isPending) return <Loading />;
  if (report.error) {
    return (
      <SafeAreaView className="flex-1 bg-background p-5">
        <Notice tone="red">{errorText(report.error)}</Notice>
      </SafeAreaView>
    );
  }
  const r = report.data;
  const Icon = CATEGORY_ICON[r.category];
  const place = communeAt(r).name;

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView edges={r.status === "open" ? ["top"] : ["top", "bottom"]} style={{ flex: 1 }}>
        <ScrollView contentContainerClassName="pb-8" showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={report.isRefetching} tintColor={colors.ink} onRefresh={() => { void Promise.all([report.refetch(), utils.following.invalidate()]); }} />}>
          <Image source={{ uri: resolveMediaUrl(r.photoUrl) }} style={{ height: 340, backgroundColor: colors.border }} contentFit="cover" />
          <View className="-mt-7 gap-5 rounded-t-3xl bg-background px-5 pt-6">
            <View className="gap-2">
              <Pill label={t(`reportDetail.status.${r.status}`)} tone={TONE[r.status]} />
              <View className="flex-row items-center gap-3">
                <IconTile tone="red" icon={<Icon color={colors.red} size={22} />} />
                <Text className="flex-1 text-[26px] font-extrabold leading-8 text-ink">{t(`report.categories.${r.category}`)}</Text>
              </View>
            </View>
            <Card className="py-1">
              <Row icon={<MapPin color={colors.muted} size={20} />} title={place ? t("reportX.near", { place }) : "—"} subtitle={t(`report.severities.${r.severity}`)} />
              <Divider />
              <Row icon={<CalendarDays color={colors.muted} size={20} />} title={formatWhen(r.createdAt)} />
              <Divider />
              <Row icon={<User color={colors.muted} size={20} />} title={t("reportDetail.reportedBy", { name: r.reporterName || "—" })} />
            </Card>
            {r.note ? <Text className="text-base leading-6 text-ink">“{r.note}”</Text> : null}
            <PlaceFollowing key={r.id} report={r} />
          </View>
        </ScrollView>
      </SafeAreaView>

      <SafeAreaView edges={["top"]} className="absolute left-0 top-0">
        <View className="pl-4">
        <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace("/")} hitSlop={12} accessibilityLabel="Back" className="mt-2 h-11 w-11 items-center justify-center rounded-full bg-card/90">
          <ChevronLeft color={colors.ink} size={24} />
        </Pressable>
        </View>
      </SafeAreaView>

      {r.status === "open" ? (
        <SafeAreaView edges={["bottom"]} className="border-t border-border bg-card">
          <View className="px-5 pb-2 pt-3">
            <Button
              label={t("reportDetail.organize")}
              onPress={() =>
                router.push({ pathname: "/cleanup/new", params: { reportId: r.id, lat: String(r.lat), lng: String(r.lng) } })
              }
            />
          </View>
        </SafeAreaView>
      ) : null}
    </View>
  );
}
