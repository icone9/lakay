import { router } from "expo-router";
import { Bell } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Text } from "~/components/text";
import { useI18n } from "~/lib/i18n";
import { useNotificationsInbox } from "~/lib/notifications-inbox";
import { colors } from "~/lib/theme";

/** Opens the inbox; shows the unread count once the inbox is live. */
export function NotificationsBell() {
  const { t } = useI18n();
  const { inbox, status } = useNotificationsInbox();
  if (status === "signed-out") return null;
  const unread = inbox?.unreadCount ?? 0;
  return (
    <Pressable
      onPress={() => router.push("/notifications")}
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `${t("notifications.open")} (${unread})` : t("notifications.open")}
      hitSlop={6}
      className="h-[44px] w-[44px] items-center justify-center rounded-full bg-card active:opacity-70"
    >
      <Bell color={colors.ink} size={22} strokeWidth={2.25} />
      {unread > 0 ? (
        <View className="absolute -right-1 -top-1 min-w-[20px] items-center rounded-full bg-pink px-1.5 py-0.5">
          <Text className="text-[11px] font-bold text-white">{unread > 99 ? "99+" : unread}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}
