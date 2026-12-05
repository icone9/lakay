import { CalendarDays, Share2 } from "lucide-react-native";
import { useState } from "react";
import { Linking, Platform, Share, View } from "react-native";
import { getApiUrl } from "~/lib/config";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { Body, Button, Notice, Section, Text } from "./ui";

export function CleanupInvitation({ cleanup, place }: { cleanup: { id: string; title: string; startsAt: string | Date }; place: string }) {
  const { t } = useI18n();
  const [notice, setNotice] = useState<string | null>(null);
  const url = `${getApiUrl()}/invite/${encodeURIComponent(cleanup.id)}`;
  async function share() {
    setNotice(null);
    const message = t("invitations.message", { title: cleanup.title, when: formatWhen(cleanup.startsAt), place, url });
    try {
      if (Platform.OS === "web" && !navigator.share) {
        await navigator.clipboard.writeText(message);
        setNotice(t("invitations.copied"));
      } else await Share.share({ title: cleanup.title, message });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setNotice(t("invitations.copyManually"));
    }
  }
  return <Section title={t("invitations.title")}>
    <Body muted>{t("invitations.explain")}</Body>
    <Button label={t("invitations.share")} variant="secondary" icon={<Share2 color={colors.ink} size={18} />} onPress={share} />
    <Text selectable className="text-[13px] text-muted">{url}</Text>
    {notice ? <Notice>{notice}</Notice> : null}
    <View><Button label={t("invitations.calendar")} variant="ghost" icon={<CalendarDays color={colors.ink} size={18} />}
      onPress={() => { void Linking.openURL(`${url}.ics`).catch(() => setNotice(t("invitations.copyManually"))); }} /></View>
  </Section>;
}
