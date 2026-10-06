import { Image } from "expo-image";
import * as Sharing from "expo-sharing";
import { Share2 } from "lucide-react-native";
import { type ComponentRef, useRef } from "react";
import { View } from "react-native";
import ViewShot from "react-native-view-shot";
import { resolveMediaUrl } from "~/lib/config";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { LogoMark } from "./logo";
import { Text } from "./text";
import { Button } from "./ui";

type Props = { title: string; people: number; bags: number; beforeUrl: string | null; afterUrl: string | null };

/**
 * The image people post to WhatsApp, Facebook and TikTok — the free acquisition
 * channel. Drawn off-screen, captured as a PNG, handed to the share sheet.
 */
export function ShareImpactButton(props: Props) {
  const { t } = useI18n();
  const shot = useRef<ComponentRef<typeof ViewShot>>(null);

  async function share() {
    const uri = await shot.current?.capture?.();
    if (!uri) return;
    await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: t("shareCard.message", { place: props.title }) });
  }

  return (
    <>
      {/* Rendered out of view so it can be captured at full size. */}
      <View style={{ position: "absolute", left: -10_000, width: 360 }} pointerEvents="none">
        <ViewShot ref={shot} options={{ format: "png", quality: 1 }}>
          <Card {...props} />
        </ViewShot>
      </View>
      <Button label={t("cleanupX.shareImpact")} icon={<Share2 color="#fff" size={18} />} onPress={share} />
    </>
  );
}

function Card(p: Props) {
  const { t } = useI18n();
  const photo = { flex: 1, height: 220, backgroundColor: colors.primarySoft } as const;
  return (
    <View collapsable={false} className="overflow-hidden bg-primary-dark">
      <View className="flex-row gap-1">
        <View className="flex-1">
          <Image source={{ uri: resolveMediaUrl(p.beforeUrl) }} style={photo} contentFit="cover" />
          <Tag label={t("cleanup.before")} color={colors.red} />
        </View>
        <View className="flex-1">
          <Image source={{ uri: resolveMediaUrl(p.afterUrl) }} style={photo} contentFit="cover" />
          <Tag label={t("cleanup.after")} color={colors.primary} />
        </View>
      </View>
      <View className="gap-2 p-5">
        <Text className="text-[28px] font-extrabold leading-8 text-white">{t("shareCard.headline")}</Text>
        <Text className="text-base font-semibold text-white/85">{p.title}</Text>
        <Text className="text-[15px] text-white/70">{t("cleanup.verifiedBody", { people: p.people, bags: p.bags })}</Text>
        <View className="mt-3 flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <LogoMark size={26} light />
            <Text className="text-lg font-extrabold text-white">Lakay</Text>
          </View>
          <Text className="text-[14px] font-bold text-gold">#NouNetwayeAyiti</Text>
        </View>
      </View>
    </View>
  );
}

function Tag({ label, color }: { label: string; color: string }) {
  return (
    <View style={{ backgroundColor: color }} className="absolute left-3 top-3 rounded-full px-3 py-1">
      <Text className="text-[12px] font-bold text-white">{label}</Text>
    </View>
  );
}
