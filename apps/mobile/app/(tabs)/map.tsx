import { communeBySlug } from "@lakay/db/places";
import { distanceM } from "@lakay/db/rules";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Flame, LocateFixed, Users, X } from "lucide-react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CATEGORY_ICON } from "~/components/icons";
import { SiteBadge, sitePinColor, SiteStatus } from "~/components/sites";
import { type Bounds, LakayMap, type LakayMapHandle, type Pin } from "~/components/map/lakay-map";
import { Text } from "~/components/text";
import { Button, Chip, IconTile, Pill } from "~/components/ui";
import { resolveMediaUrl } from "~/lib/config";
import { formatDistance, formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { type Coords, currentPosition, currentPositionIfAllowed, lastKnownPosition } from "~/lib/location";
import { colors } from "~/lib/theme";
import { everyLoaded, useOnline } from "~/lib/offline-cache";
import { trpc } from "~/lib/trpc";

type Filter = "all" | "hotspots" | "cleanups" | "sites" | "cleaned";
type Kind = "report" | "cleanup" | "site";
type Selected = { kind: Kind; id: string } | null;

/** Pin ids carry their kind: "r:…", "c:…", "s:…". */
const PREFIX: Record<Kind, string> = { report: "r", cleanup: "c", site: "s" };
const KIND_OF: Record<string, Kind> = { r: "report", c: "cleanup", s: "site" };

/** Street level around the viewer; commune level when we don't know where they are. */
const ZOOM = 15;
const COMMUNE_ZOOM = 13;

/** The API refuses areas wider than 2°; a zoomed-out map asks for the middle of the view. */
function clamp(b: Bounds): Bounds {
  const lat = (b.minLat + b.maxLat) / 2;
  const lng = (b.minLng + b.maxLng) / 2;
  const dLat = Math.min(b.maxLat - b.minLat, 2) / 2;
  const dLng = Math.min(b.maxLng - b.minLng, 2) / 2;
  return { minLat: lat - dLat, maxLat: lat + dLat, minLng: lng - dLng, maxLng: lng + dLng };
}

export default function MapScreen() {
  const { t } = useI18n();
  const mapRef = useRef<LakayMapHandle>(null);
  const me = trpc.me.get.useQuery();
  const home = communeBySlug(me.data?.communityId) ?? communeBySlug("port-au-prince")!;
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<Selected>(null);
  const [here, setHere] = useState<Coords | null>(null);
  const [heat, setHeat] = useState(false);

  // Without a connection, every place already seen (kept between launches) stands in.
  const queryClient = useQueryClient();
  const online = useOnline();
  const reports = trpc.reports.inBounds.useQuery(bounds!, { enabled: Boolean(bounds), placeholderData: (prev) => prev ?? everyLoaded(queryClient, "reports.inBounds") });
  const cleanups = trpc.cleanups.inBounds.useQuery(bounds!, { enabled: Boolean(bounds), placeholderData: (prev) => prev ?? everyLoaded(queryClient, "cleanups.inBounds") });
  const sites = trpc.sites.inBounds.useQuery(bounds!, { enabled: Boolean(bounds), placeholderData: (prev) => prev ?? everyLoaded(queryClient, "sites.inBounds") });

  // Instant guess from the last fix, then a fresh one if location is already allowed.
  useEffect(() => {
    let cancelled = false;
    const go = (pos: Coords | null) => {
      if (!pos || cancelled) return;
      setHere(pos);
      mapRef.current?.flyTo(pos, ZOOM);
    };
    lastKnownPosition().then(go).catch(() => undefined);
    currentPositionIfAllowed().then(go).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function locate() {
    const pos = await currentPosition().catch(() => null);
    if (!pos) return;
    setHere(pos);
    mapRef.current?.flyTo(pos, 16);
  }

  const showReport = (status: string) =>
    filter === "all" ? status !== "rejected" : filter === "hotspots" ? status === "open" || status === "planned" : filter === "cleaned" && status === "cleaned";
  const showCleanups = filter === "all" || filter === "cleanups";
  const showSites = filter === "all" || filter === "sites";

  const pins = useMemo<Pin[]>(() => {
    const out: Pin[] = [];
    for (const r of reports.data ?? []) {
      if (!showReport(r.status)) continue;
      out.push({
        id: `r:${r.id}`,
        lat: r.lat,
        lng: r.lng,
        color: r.status === "cleaned" ? colors.primary : r.status === "planned" ? colors.amber : colors.red,
        icon: r.status === "cleaned" ? "check" : "trash",
      });
    }
    if (showCleanups) {
      for (const c of cleanups.data ?? []) {
        if (c.status === "verified") continue;
        out.push({ id: `c:${c.id}`, lat: c.lat, lng: c.lng, color: colors.blue, icon: "users" });
      }
    }
    if (showSites) {
      for (const s of sites.data ?? []) {
        out.push({ id: `s:${s.id}`, lat: s.lat, lng: s.lng, color: sitePinColor(s), icon: "recycle" });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reports.data, cleanups.data, sites.data, filter]);

  const report = selected?.kind === "report" ? reports.data?.find((r) => r.id === selected.id) : undefined;
  const cleanup = selected?.kind === "cleanup" ? cleanups.data?.find((c) => c.id === selected.id) : undefined;
  const site = selected?.kind === "site" ? sites.data?.find((s) => s.id === selected.id) : undefined;
  const away = (p: { lat: number; lng: number }) => (here ? t("homeX.away", { d: formatDistance(distanceM(here, p)) }) : null);

  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: t("mapX.all") },
    { key: "hotspots", label: t("mapX.hotspots") },
    { key: "cleanups", label: t("mapX.cleanups") },
    { key: "sites", label: t("mapX.sites") },
    { key: "cleaned", label: t("mapX.cleaned") },
  ];

  return (
    <View className="flex-1 bg-background">
      <LakayMap
        ref={mapRef}
        style={{ flex: 1 }}
        center={home}
        zoom={COMMUNE_ZOOM}
        pins={pins}
        activeId={selected ? `${PREFIX[selected.kind]}:${selected.id}` : null}
        me={here}
        heatmap={heat}
        outline={me.data?.communityId ?? null}
        onMapPress={() => setSelected(null)}
        onPinPress={(id) => {
          const [prefix, raw] = id.split(":") as [string, string];
          setSelected({ kind: KIND_OF[prefix]!, id: raw });
        }}
        onRegionChange={(b) => setBounds(clamp(b))}
      />

      {/* Filters */}
      <SafeAreaView edges={["top"]} className="absolute left-0 right-0 top-0" pointerEvents="box-none">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-4 pt-2">
          {filters.map((f) => (
            <View key={f.key} style={shadow} className="rounded-full">
              <Chip label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
            </View>
          ))}
        </ScrollView>
        {!online ? (
          <View style={shadow} className="mx-4 mt-2 self-start rounded-full bg-ink px-4 py-2">
            <Text className="text-[13px] font-bold text-card">{t("mapX.offline")}</Text>
          </View>
        ) : null}
      </SafeAreaView>

      {/* Bottom: locate + selected card */}
      <View className="absolute bottom-0 left-0 right-0 gap-3 p-4" pointerEvents="box-none">
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel={t("mapX.heatmap")}
          accessibilityState={{ checked: heat }}
          onPress={() => setHeat((on) => !on)}
          style={shadow}
          className={`h-12 w-12 items-center justify-center self-end rounded-full active:opacity-80 ${heat ? "bg-red" : "bg-card"}`}
        >
          <Flame color={heat ? colors.card : colors.ink} size={22} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={locate}
          style={shadow}
          className="h-12 w-12 items-center justify-center self-end rounded-full bg-card active:opacity-80"
        >
          <LocateFixed color={colors.ink} size={22} />
        </Pressable>

        {report ? (
          <View style={shadow} className="gap-4 rounded-[28px] bg-card p-4">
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
                    label={t("mapX.organize")}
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
          <View style={shadow} className="gap-4 rounded-[28px] bg-card p-4">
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

        {site ? (
          <View style={shadow} className="gap-4 rounded-[28px] bg-card p-4">
            <View className="flex-row items-center gap-3">
              <SiteBadge kind={site.kind} size={52} />
              <View className="flex-1 gap-1">
                <Text className="text-[16px] font-bold text-ink" numberOfLines={1}>{site.name}</Text>
                <Text className="text-[13px] text-muted">
                  {[t(`sites.kinds.${site.kind}`), away(site)].filter(Boolean).join(" · ")}
                </Text>
                <SiteStatus site={site} />
              </View>
              <CloseButton onPress={() => setSelected(null)} />
            </View>
            <Button small label={t("mapX.seeSite")} onPress={() => router.push(`/sites/${site.id}`)} />
          </View>
        ) : null}
      </View>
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
