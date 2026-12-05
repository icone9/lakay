import { router } from "expo-router";
import { ArrowUpRight, X } from "lucide-react-native";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Emoji, type EmojiName } from "~/components/emoji";
import { Text } from "~/components/text";
import { Press3D } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";

/** The "+" sheet. Three choices, big and in colour. */
export default function Action() {
  const { t } = useI18n();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const close = () => router.canGoBack() ? router.back() : router.replace("/");
  return (
    <Pressable className="flex-1 justify-end bg-ink/50" onPress={close}>
      <Pressable onPress={() => undefined} style={{ maxHeight: height - insets.top - 12 }}>
        <SafeAreaView edges={["bottom"]} style={{ maxHeight: height - insets.top - 12, flexShrink: 1 }} className="rounded-t-[32px] bg-background">
          <ScrollView showsVerticalScrollIndicator={false} contentContainerClassName="gap-3 px-5 pb-4 pt-4">
            <View className="mb-1 flex-row items-center gap-3">
              <Text accessibilityRole="header" className="flex-1 font-display text-[28px] leading-[32px] text-ink">{t("action.title")}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={close} className="h-[44px] w-[44px] items-center justify-center rounded-full bg-surface">
                <X color={colors.ink} size={22} />
              </Pressable>
            </View>
            <Option bg={colors.orange} emoji="camera" title={t("action.report")} hint={t("action.reportHint")} onPress={() => router.replace("/report/new")} />
            <Option bg={colors.purpleShadow} emoji="broom" title={t("action.organize")} hint={t("action.organizeHint")} onPress={() => router.replace("/cleanup/new")} />
            <Option bg={colors.cyan} emoji="wastebasket" title={t("action.site")} hint={t("action.siteHint")} onPress={() => router.replace("/sites/new")} />
          </ScrollView>
        </SafeAreaView>
      </Pressable>
    </Pressable>
  );
}

function Option(props: { bg: string; emoji: EmojiName; title: string; hint: string; onPress: () => void }) {
  const light = props.bg === colors.purpleShadow;
  return (
    <Press3D face={props.bg} radius={28} onPress={props.onPress} accessibilityLabel={props.title}>
      <View className="min-h-[124px] flex-row items-center gap-3 p-4">
        <View className="flex-1 gap-1.5">
          <Text className={`font-display text-[22px] leading-[26px] ${light ? "text-white" : "text-ink"}`}>{props.title}</Text>
          <Text className={`text-[14px] font-semibold leading-5 ${light ? "text-white" : "text-ink"}`}>{props.hint}</Text>
        </View>
        <View className="items-end gap-2 self-stretch justify-between">
          <ArrowUpRight color={light ? "#fff" : colors.ink} size={20} strokeWidth={2.5} />
          <Emoji name={props.emoji} size={48} />
        </View>
      </View>
    </Press3D>
  );
}
