import { SITE_KINDS, type SiteKind } from "@lakay/db/constants";
import { communeAt } from "@lakay/db/places";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { router } from "expo-router";
import { MapPin, RefreshCw } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Emoji } from "~/components/emoji";
import { SITE_KIND_BG, SITE_KIND_EMOJI } from "~/components/sites";
import { Text } from "~/components/text";
import { Body, Button, Field, Header, IconTile, Notice, Screen, Step, Title } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { type Coords, currentPosition } from "~/lib/location";
import { takePhoto, uploadPhoto } from "~/lib/photos";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

/**
 * Add a place trash can go, standing there: photo → place → already there or an idea →
 * kind → name and hours. The GPS fix is the site's location.
 */
export default function NewSite() {
  const { t, errorText } = useI18n();
  const utils = trpc.useUtils();
  const create = trpc.sites.create.useMutation();
  const [photo, setPhoto] = useState<string | null>(null);
  const [fix, setFix] = useState<Coords | null>(null);
  const [existing, setExisting] = useState<boolean | null>(null);
  const [kind, setKind] = useState<SiteKind | null>(null);
  const [name, setName] = useState("");
  const [schedule, setSchedule] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string | null; duplicateOf: string | null } | null>(null);

  const capture = useCallback(async () => {
    setError(null);
    try {
      const uri = await takePhoto();
      if (uri) setPhoto(uri);
    } catch (e) {
      setError(errorText(e));
    }
  }, [errorText]);

  useEffect(() => {
    currentPosition().then(setFix).catch((e) => setError(errorText(e)));
    void capture();
  }, [capture, errorText]);

  const ready = photo && fix && existing !== null && kind && name.trim().length >= 3;

  async function submit() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const { id: photoId } = await uploadPhoto(photo, fix);
      const res = await create.mutateAsync({
        photoId,
        ...fix,
        kind,
        name: name.trim(),
        schedule: schedule.trim() || undefined,
        note: note.trim() || undefined,
        existing,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void utils.sites.invalidate();
      setDone(res);
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    const target = done.id ?? done.duplicateOf!;
    return (
      <Screen
        edges={["top", "bottom"]}
        footer={
          <>
            <Button label={done.id ? t("mapX.seeSite") : t("sites.viewExisting")} onPress={() => router.replace(`/sites/${target}`)} />
            <Button label={t("common.continue")} variant="secondary" onPress={() => router.back()} />
          </>
        }
      >
        <View className="items-center gap-5 pt-24">
          <Emoji name={done.id ? "partyPopper" : "roundPushpin"} size={96} />
          <Text className="px-4 text-center font-display text-[24px] leading-8 text-ink">
            {done.duplicateOf ? t("sites.duplicate") : existing ? t("sites.created") : t("sites.createdProposed")}
          </Text>
        </View>
      </Screen>
    );
  }

  const place = fix ? communeAt(fix).name : null;

  return (
    <Screen
      footer={
        <>
          {error ? <Notice tone="red">{error}</Notice> : null}
          <Button label={t("sites.create")} onPress={submit} loading={busy} disabled={!ready} />
        </>
      }
    >
      <Header />
      <Title>{t("sites.newTitle")}</Title>

      <Step n={1} title={t("sites.stepPhoto")}>
        {photo ? (
          <View>
            <Image source={{ uri: photo }} style={{ height: 200, borderRadius: 24, backgroundColor: colors.border }} contentFit="cover" />
            <Pressable
              onPress={capture}
              accessibilityLabel={t("report.retake")}
              className="absolute bottom-3 right-3 h-11 flex-row items-center gap-2 rounded-full bg-ink/80 px-4 active:opacity-80"
            >
              <RefreshCw color="#fff" size={16} />
              <Text className="text-[14px] font-bold text-white">{t("report.retake")}</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={capture} className="h-48 items-center justify-center gap-3 rounded-[28px] bg-lime active:opacity-80">
            <Emoji name="camera" size={64} />
            <Text className="text-[16px] font-bold text-ink">{t("report.takePhoto")}</Text>
          </Pressable>
        )}
      </Step>

      <Step n={2} title={t("sites.stepPlace")}>
        <View className="flex-row items-center gap-3 rounded-[24px] bg-card p-3">
          <IconTile size={44} tone="purple" icon={<MapPin color={colors.purple} size={20} />} />
          {fix ? (
            <Text className="flex-1 text-[15px] font-bold text-ink">{place ? t("reportX.near", { place }) : "—"}</Text>
          ) : (
            <View className="flex-1 flex-row items-center gap-2">
              <ActivityIndicator color={colors.muted} size="small" />
              <Body muted>{t("report.locating")}</Body>
            </View>
          )}
        </View>
      </Step>

      <Step n={3} title={t("sites.stepExists")}>
        <View className="flex-row gap-2.5">
          <Choice selected={existing === true} title={t("sites.existsYes")} hint={t("sites.existsYesHint")} onPress={() => setExisting(true)} />
          <Choice selected={existing === false} title={t("sites.existsNo")} hint={t("sites.existsNoHint")} onPress={() => setExisting(false)} />
        </View>
      </Step>

      <Step n={4} title={t("sites.stepKind")}>
        <View className="gap-2">
          {SITE_KINDS.map((k) => {
            const on = kind === k;
            return (
              <Pressable
                key={k}
                onPress={() => setKind(k)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                className={`flex-row items-center gap-3 rounded-[22px] p-2.5 ${on ? "bg-ink" : "bg-card"}`}
              >
                <View style={{ backgroundColor: SITE_KIND_BG[k] }} className="h-12 w-12 items-center justify-center rounded-[16px]">
                  <Emoji name={SITE_KIND_EMOJI[k]} size={30} />
                </View>
                <View className="flex-1">
                  <Text className={`text-[16px] font-bold ${on ? "text-white" : "text-ink"}`}>{t(`sites.kinds.${k}`)}</Text>
                  <Text className={`text-[13px] ${on ? "text-white/70" : "text-muted"}`} numberOfLines={2}>{t(`sites.kindHints.${k}`)}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </Step>

      <Field label={t("sites.name")} placeholder={t("sites.namePlaceholder")} value={name} onChangeText={setName} maxLength={60} />
      <Field label={t("sites.schedule")} placeholder={t("sites.schedulePlaceholder")} value={schedule} onChangeText={setSchedule} maxLength={120} />
      <Field label={t("sites.note")} placeholder={t("sites.notePlaceholder")} value={note} onChangeText={setNote} maxLength={280} />
    </Screen>
  );
}

function Choice({ selected, title, hint, onPress }: { selected: boolean; title: string; hint: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      className={`flex-1 gap-1 rounded-[22px] p-4 ${selected ? "bg-ink" : "bg-card"}`}
    >
      <Text className={`text-[16px] font-bold ${selected ? "text-lime" : "text-ink"}`}>{title}</Text>
      <Text className={`text-[13px] leading-[18px] ${selected ? "text-white/75" : "text-muted"}`}>{hint}</Text>
    </Pressable>
  );
}
