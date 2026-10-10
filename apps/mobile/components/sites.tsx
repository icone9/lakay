import type { SiteCondition, SiteKind, SiteStage } from "@lakay/db/constants";
import { View } from "react-native";
import { Emoji, type EmojiName } from "~/components/emoji";
import { Text } from "~/components/text";
import { Pill, type Tone } from "~/components/ui";
import { formatDistance } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";

export const SITE_KIND_EMOJI: Record<SiteKind, EmojiName> = {
  collection: "deliveryTruck",
  bin: "wastebasket",
  dump: "package",
  recycling: "recyclingSymbol",
  compost: "seedling",
};

export const SITE_KIND_BG: Record<SiteKind, string> = {
  collection: colors.orange,
  bin: colors.lime,
  dump: colors.purple,
  recycling: colors.cyan,
  compost: colors.pink,
};

type SiteState = { stage: SiteStage; condition: SiteCondition };

/** Map pin colour: proposed is pink, then green / orange / grey by condition. */
export function sitePinColor(s: SiteState): string {
  if (s.stage === "proposed") return colors.pink;
  return s.condition === "full" ? colors.orange : s.condition === "closed" ? colors.muted : colors.purple;
}

/** The one status a person needs: "Proposed", or how it's doing today. */
export function SiteStatus({ site }: { site: SiteState }) {
  const { t } = useI18n();
  if (site.stage === "proposed") return <Pill label={t("sites.stage.proposed")} tone="pink" />;
  const tone: Tone = site.condition === "full" ? "amber" : site.condition === "closed" ? "muted" : "green";
  return <Pill label={t(`sites.condition.${site.condition}`)} tone={tone} />;
}

/** Kind icon on its colour, used in lists and headers. */
export function SiteBadge({ kind, size = 52 }: { kind: SiteKind; size?: number }) {
  return (
    <View style={{ width: size, height: size, backgroundColor: SITE_KIND_BG[kind] }} className="items-center justify-center rounded-[18px]">
      <Emoji name={SITE_KIND_EMOJI[kind]} size={size * 0.62} />
    </View>
  );
}

/** A list line: kind · name · distance, caretakers · status. */
export function SiteLine({
  site,
}: {
  site: SiteState & { kind: SiteKind; name: string; distanceM?: number; caretakers?: number; verifiedAt?: Date | string | null };
}) {
  const { t } = useI18n();
  const sub = [
    t(`sites.kinds.${site.kind}`),
    site.distanceM !== undefined ? formatDistance(site.distanceM) : null,
    site.caretakers ? t("sites.caretakers", { n: site.caretakers }) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <View className="flex-row items-center gap-3">
      <SiteBadge kind={site.kind} size={50} />
      <View className="flex-1 gap-0.5">
        <Text className="text-[16px] font-bold text-ink" numberOfLines={1}>
          {site.name}
          {site.verifiedAt ? <Text className="text-lime-deep"> ✓</Text> : null}
        </Text>
        <Text className="text-[13px] text-muted" numberOfLines={1}>{sub}</Text>
      </View>
      <SiteStatus site={site} />
    </View>
  );
}
