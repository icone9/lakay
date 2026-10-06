import { communeBySlug } from "@lakay/db/places";
import { distanceM } from "@lakay/db/rules";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Check, LocateFixed, Trash2, Users, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import MapView, { Marker, type Region } from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";
import { CATEGORY_ICON } from "~/components/icons";
import { Text } from "~/components/text";
import { Button, Chip, IconTile, Pill } from "~/components/ui";
import { resolveMediaUrl } from "~/lib/config";
import { formatDistance, formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { type Coords, currentPosition, lastKnownPosition } from "~/lib/location";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

type Filter = "all" | "hotspots" | "cleanups" | "cleaned";
type Bounds = { minLat: number; maxLat: number; minLng: number; maxLng: number };
type Selected = { kind: "report"; id: string } | { kind: "cleanup"; id: string } | null;

const ZOOM = { latitudeDelta: 0.035, longitudeDelta: 0.035 };

function boundsOf(r: Region): Bounds {
  // The API refuses areas wider than 2°; a zoomed-out map just shows the middle.
  const lat = Math.min(r.latitudeDelta, 2) / 2;
  const lng = Math.min(r.longitudeDelta, 2) / 2;
  return { minLat: r.latitude - lat, maxLat: r.latitude + lat, minLng: r.longitude - lng, maxLng: r.longitude + lng };
}

/**
 * Custom marker views are snapshotted on Android; tracking changes only briefly after
 * mount keeps 300 pins smooth without rendering them blank.
 */
function useSettled(ms = 600) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSettled(true), ms);
    return () => clearTimeout(id);
  }, [ms]);
  return settled;
}

export default function MapScreen() {
  const { t } = useI18n();
  const mapRef = useRef<MapView>(null);
  const me = trpc.me.get.useQuery();
  const home = communeBySlug(me.data?.communityId) ?? communeBySlug("port-au-prince")!;
  const initial: Region = { latitude: home.lat, longitude: home.lng, ...ZOOM };
  const [bounds, setBounds] = useState<Bounds>(boundsOf(initial));
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<Selected>(null);
  const [here, setHere] = useState<Coords | null>(null);
  const settled = useSettled();

  const reports = trpc.reports.inBounds.useQuery(bounds, { placeholderData: (prev) => prev });
  const cleanups = trpc.cleanups.inBounds.useQuery(bounds, { placeholderData: (prev) => prev });

  useEffect(() => {
    lastKnownPosition()
      .then((pos) => {
        if (!pos) return;
        setHere(pos);
        mapRef.current?.animateToRegion({ latitude: pos.lat, longitude: pos.lng, ...ZOOM }, 0);
      })
      .catch(() => undefined);
  }, []);

  async function locate() {
    const pos = await currentPosition().catch(() => null);
    if (!pos) return;
    setHere(pos);
    mapRef.current?.animateToRegion({ latitude: pos.lat, longitude: pos.lng, ...ZOOM }, 400);
  }

  const showReport = (status: string) =>
    filter === "all" ? status !== "rejected" : filter === "hotspots" ? status === "open" || status === "planned" : filter === "cleaned" && status === "cleaned";
  const showCleanups = filter === "all" || filter === "cleanups";

  const visibleReports = (reports.data ?? []).filter((r) => showReport(r.status));
  const visibleCleanups = showCleanups ? (cleanups.data ?? []).filter((c) => c.status !== "verified") : [];

  const report = selected?.kind === "report" ? reports.data?.find((r) => r.id === selected.id) : undefined;
  const cleanup = selected?.kind === "cleanup" ? cleanups.data?.find((c) => c.id === selected.id) : undefined;
  const away = (p: { lat: number; lng: number }) => (here ? t("homeX.away", { d: formatDistance(distanceM(here, p)) }) : null);

  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: t("mapX.all") },
    { key: "hotspots", label: t("mapX.hotspots") },
    { key: "cleanups", label: t("mapX.cleanups") },
    { key: "cleaned", label: t("mapX.cleaned") },
  ];

  return (
    <View className="flex-1 bg-background">
      <MapView
        ref={mapRef}
        style={{ flex: 1 }}
        initialRegion={initial}
        showsUserLocation
        showsMyLocationButton={false}
        toolbarEnabled={false}
        onPress={() => setSelected(null)}
        onRegionChangeComplete={(r) => setBounds(boundsOf(r))}
      >
        {visibleReports.map((r) => (
          <Marker
            key={`r-${r.id}`}
            coordinate={{ latitude: r.lat, longitude: r.lng }}
            tracksViewChanges={!settled}
            onPress={(e) => {
              e.stopPropagation();
              setSelected({ kind: "report", id: r.id });
            }}
          >
            <Pin
              color={r.status === "cleaned" ? colors.primary : r.status === "planned" ? colors.amber : colors.red}
              icon={r.status === "cleaned" ? <Check color="#fff" size={16} strokeWidth={3} /> : <Trash2 color="#fff" size={15} />}
              active={selected?.kind === "report" && selected.id === r.id}
            />
          </Marker>
        ))}
        {visibleCleanups.map((c) => (
          <Marker
            key={`c-${c.id}`}
            coordinate={{ latitude: c.lat, longitude: c.lng }}
            tracksViewChanges={!settled}
            onPress={(e) => {
              e.stopPropagation();
              setSelected({ kind: "cleanup", id: c.id });
            }}
          >
            <Pin color={colors.blue} icon={<Users color="#fff" size={15} />} active={selected?.kind === "cleanup" && selected.id === c.id} />
          </Marker>
        ))}
      </MapView>

      {/* Filters */}
      <SafeAreaView edges={["top"]} className="absolute left-0 right-0 top-0" pointerEvents="box-none">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-4 pt-2">
          {filters.map((f) => (
            <View key={f.key} style={shadow} className="rounded-full">
              <Chip label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>

      {/* Bottom: locate + selected card */}
      <View className="absolute bottom-0 left-0 right-0 gap-3 p-4" pointerEvents="box-none">
        <Pressable
          accessibilityRole="button"
          onPress={locate}
          style={shadow}
          className="h-12 w-12 items-center justify-center self-end rounded-full bg-card active:opacity-80"
        >
          <LocateFixed color={colors.ink} size={22} />
        </Pressable>

        {report ? (
          <View style={shadow} className="gap-4 rounded-3xl bg-card p-4">
            <View className="flex-row gap-3">
              <Image source={{ uri: resolveMediaUrl(report.photoUrl) }} style={{ width: 76, height: 76, borderRadius: 16, backgroundColor: colors.border }} contentFit="cover" />
              <View className="flex-1 gap-1">
                <View className="flex-row items-center gap-1.5">
                  {(() => {
                    const Icon = CATEGORY_ICON[report.category];
                    return <Icon color={colors.red} size={16} />;
                  })()}
                  <Text className="flex-1 text-[16px] font-bold text-ink" numberOfLines={1}>
                    {t(`report.categories.${report.category}`)}
                  </Text>
                  <CloseButton onPress={() => setSelected(null)} />
                </View>
                <Text className="text-[13px] text-muted">
                  {[away(report), t(`report.severities.${report.severity}`)].filter(Boolean).join(" · ")}
                </Text>
                <Pill
                  label={t(`reportDetail.status.${report.status}`)}
                  tone={report.status === "cleaned" ? "green" : report.status === "planned" ? "amber" : "red"}
                />
              </View>
            </View>
            <View className="flex-row gap-2">
              {report.status === "open" ? (
                <View className="flex-1">
                  <Button
                    small
                    label={t("reportDetail.organize")}
                    onPress={() =>
                      router.push({ pathname: "/cleanup/new", params: { reportId: report.id, lat: String(report.lat), lng: String(report.lng) } })
                    }
                  />
                </View>
              ) : null}
              <View className="flex-1">
                <Button small variant="secondary" label={t("mapX.details")} onPress={() => router.push(`/report/${report.id}`)} />
              </View>
            </View>
          </View>
        ) : null}

        {cleanup ? (
          <View style={shadow} className="gap-4 rounded-3xl bg-card p-4">
            <View className="flex-row items-center gap-3">
              <IconTile tone="blue" icon={<Users color={colors.blue} size={22} />} />
              <View className="flex-1 gap-0.5">
                <Text className="text-[16px] font-bold text-ink" numberOfLines={1}>{cleanup.title}</Text>
                <Text className="text-[13px] text-muted">
                  {[formatWhen(cleanup.startsAt), away(cleanup)].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <CloseButton onPress={() => setSelected(null)} />
            </View>
            <Button small label={t("mapX.seeCleanup")} onPress={() => router.push(`/cleanup/${cleanup.id}`)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Pin({ color, icon, active }: { color: string; icon: React.ReactNode; active?: boolean }) {
  const size = active ? 40 : 32;
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderWidth: 3, borderColor: "#fff", ...shadow }}
      className="items-center justify-center"
    >
      {icon}
    </View>
  );
}

function CloseButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" className="h-7 w-7 items-center justify-center rounded-full bg-background">
      <X color={colors.muted} size={16} />
    </Pressable>
  );
}

const shadow = {
  shadowColor: "#0E1A13",
  shadowOpacity: 0.12,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 3 },
  elevation: 4,
};
