import { router } from "expo-router";
import { ArrowUpRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Emoji, type EmojiName } from "~/components/emoji";
import { Text } from "~/components/text";
import { Press3D } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";

/** The "+" sheet. Three choices, big and in colour. */
export default function Action() {
  const { t } = useI18n();
  return (
    <Pressable className="flex-1 justify-end bg-ink/50" onPress={() => router.back()}>
      <Pressable onPress={() => undefined}>
        <SafeAreaView edges={["bottom"]} className="rounded-t-[32px] bg-background">
          <View className="gap-3 px-5 pb-4 pt-3">
            <View className="mb-2 h-1.5 w-12 self-center rounded-full bg-border-dark" />
            <Text className="mb-1 font-display text-[28px] leading-[32px] text-ink">{t("action.title")}</Text>
            <Option bg={colors.orange} emoji="camera" title={t("action.report")} hint={t("action.reportHint")} onPress={() => router.replace("/report/new")} />
            <Option bg={colors.purple} emoji="broom" title={t("action.organize")} hint={t("action.organizeHint")} onPress={() => router.replace("/cleanup/new")} />
            <Option bg={colors.cyan} emoji="wastebasket" title={t("action.site")} hint={t("action.siteHint")} onPress={() => router.replace("/sites/new")} />
          </View>
        </SafeAreaView>
      </Pressable>
    </Pressable>
  );
}

function Option(props: { bg: string; emoji: EmojiName; title: string; hint: string; onPress: () => void }) {
  return (
    <Press3D face={props.bg} radius={28} onPress={props.onPress} accessibilityLabel={props.title}>
      <View className="min-h-[124px] flex-row items-center gap-3 p-5">
        <View className="flex-1 gap-1.5">
          <Text className="font-display text-[22px] text-white">{props.title}</Text>
          <Text className="text-[14px] font-semibold leading-5 text-white/85">{props.hint}</Text>
        </View>
        <Emoji name={props.emoji} size={70} />
        <View className="absolute right-4 top-4 h-8 w-8 items-center justify-center rounded-full bg-white/25">
          <ArrowUpRight color="#fff" size={18} strokeWidth={2.5} />
        </View>
      </View>
    </Press3D>
  );
}
