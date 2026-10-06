import { router } from "expo-router";
import { Camera, ChevronRight, Users } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "~/components/text";
import { IconTile } from "~/components/ui";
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
          <View className="mb-2 h-1.5 w-10 self-center rounded-full bg-border" />
          <Text className="mb-1 text-[22px] font-extrabold text-ink">{t("action.title")}</Text>
          <Option
            icon={<Camera color={colors.red} size={26} />}
            tone="red"
            title={t("action.report")}
            hint={t("action.reportHint")}
            onPress={() => router.replace("/report/new")}
          />
          <Option
            icon={<Users color={colors.primary} size={26} />}
            tone="green"
            title={t("action.organize")}
            hint={t("action.organizeHint")}
            onPress={() => router.replace("/cleanup/new")}
          />
          </View>
        </SafeAreaView>
      </Pressable>
    </Pressable>
  );
}

function Option(props: { icon: ReactNode; tone: "red" | "green"; title: string; hint: string; onPress: () => void }) {
  return (
    <Pressable onPress={props.onPress} className="flex-row items-center gap-4 rounded-3xl bg-card p-4 active:scale-[0.98] active:opacity-90">
      <IconTile size={56} tone={props.tone} icon={props.icon} />
      <View className="flex-1 gap-1">
        <Text className="text-[17px] font-bold text-ink">{props.title}</Text>
        <Text className="text-[14px] leading-5 text-muted">{props.hint}</Text>
      </View>
      <ChevronRight color={colors.faint} size={20} />
    </Pressable>
  );
}
