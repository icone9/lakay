import { router } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Emoji, type EmojiName } from "~/components/emoji";
import { Text } from "~/components/text";
import { Press3D } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";

/** The centre "+" sheet. Two choices, both big. */
export default function Action() {
  const { t } = useI18n();
  return (
    <Pressable className="flex-1 justify-end bg-ink/50" onPress={() => router.back()}>
      <Pressable onPress={() => undefined}>
        <SafeAreaView edges={["bottom"]} className="rounded-t-3xl bg-background">
          <View className="gap-3 px-5 pb-4 pt-3">
            <View className="mb-2 h-1.5 w-12 self-center rounded-full bg-border" />
            <Text className="mb-1 text-[24px] font-black text-ink">{t("action.title")}</Text>
            <Option emoji="camera" title={t("action.report")} hint={t("action.reportHint")} onPress={() => router.replace("/report/new")} />
            <Option emoji="broom" title={t("action.organize")} hint={t("action.organizeHint")} onPress={() => router.replace("/cleanup/new")} />
          </View>
        </SafeAreaView>
      </Pressable>
    </Pressable>
  );
}

function Option(props: { emoji: EmojiName; title: string; hint: string; onPress: () => void }) {
  return (
    <Press3D face={colors.card} edge={colors.border} border={colors.border} radius={24} onPress={props.onPress} accessibilityLabel={props.title}>
      <View className="flex-row items-center gap-4 p-4">
        <Emoji name={props.emoji} size={52} />
        <View className="flex-1 gap-1">
          <Text className="text-[18px] font-black text-ink">{props.title}</Text>
          <Text className="text-[14px] leading-5 text-muted">{props.hint}</Text>
        </View>
        <ChevronRight color={colors.faint} size={22} strokeWidth={2.75} />
      </View>
    </Press3D>
  );
}
