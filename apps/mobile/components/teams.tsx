import { router } from "expo-router";
import { ChevronRight, Users } from "lucide-react-native";
import { useState } from "react";
import { Platform, Pressable, Share, View } from "react-native";
import { getApiUrl } from "~/lib/config";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { Body, Button, Card, Notice, Text } from "./ui";

export function TeamHomeLink() {
  const { t } = useI18n();
  return <Pressable accessibilityRole="button" onPress={() => router.push("/teams")}>
    <Card className="flex-row items-center gap-3"><View className="h-12 w-12 items-center justify-center rounded-full bg-lime"><Users size={24} color={colors.ink} /></View>
      <View className="flex-1 gap-1"><Text className="text-[17px] font-bold text-ink">{t("teams.open")}</Text><Body muted>{t("teams.openBody")}</Body></View><ChevronRight size={20} color={colors.ink} />
    </Card></Pressable>;
}
export function TeamCard({ team }: { team: { id: string; name: string; communityName: string; members: number; role?: "owner" | "organizer" | "member" } }) {
  const { t } = useI18n();
  return <Pressable accessibilityRole="button" onPress={() => router.push(`/teams/${team.id}`)}><Card className="gap-2">
    <View className="flex-row items-center gap-3"><View className="flex-1 gap-1"><Text className="font-display text-[23px] leading-[28px] text-ink">{team.name}</Text><Body muted>{team.communityName}</Body></View><ChevronRight color={colors.muted} size={20} /></View>
    <Text className="text-[13px] font-semibold text-ink">{t("teams.members", { n: team.members })}{team.role ? ` · ${t(`teams.${team.role}`)}` : ""}</Text>
  </Card></Pressable>;
}
export function TeamShare({ id, name }: { id: string; name: string }) {
  const { t } = useI18n();
  const [notice, setNotice] = useState<string | null>(null);
  const url = `${getApiUrl()}/invite/team/${encodeURIComponent(id)}`;
  async function share() {
    setNotice(null);
    const message = t("teams.shareMessage", { name, url });
    try {
      if (Platform.OS === "web" && !navigator.share) { await navigator.clipboard.writeText(message); setNotice(t("invitations.copied")); }
      else await Share.share({ title: name, message });
    } catch (e) { if (!(e instanceof Error && e.name === "AbortError")) setNotice(t("invitations.copyManually")); }
  }
  return <View className="gap-2"><Button small variant="secondary" label={t("teams.share")} onPress={share} /><Text selectable className="text-[12px] text-muted">{url}</Text>{notice ? <Notice>{notice}</Notice> : null}</View>;
}
