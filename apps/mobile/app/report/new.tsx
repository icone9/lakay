import { communeAt } from "@lakay/db/places";
import { REPORT_CATEGORIES, type ReportCategory, SEVERITIES, type Severity } from "@lakay/db/constants";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as Location from "expo-location";
import { router, useLocalSearchParams } from "expo-router";
import { Camera, CloudUpload, MapPin, PartyPopper, RefreshCw, Search } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Emoji } from "~/components/emoji";
import { CATEGORY_ICON } from "~/components/icons";
import { Text } from "~/components/text";
import { Body, Button, Field, Header, IconTile, Notice, Screen, Segmented, Step, Title } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { PermissionError } from "~/lib/location";
import { takePhoto } from "~/lib/photos";
import { enqueueReport, flushReports, type SendOutcome } from "~/lib/queue";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

type Fix = { lat: number; lng: number; accuracy: number | null };

/** Photo → place → type → size → send. Target: under 30 seconds, works with no signal. */
export default function NewReport() {
  const { t, errorText } = useI18n();
  const utils = trpc.useUtils();
  const params = useLocalSearchParams<{ previousReportId?: string }>();
  const previousReportId = typeof params.previousReportId === "string" && /^[\w-]{1,64}$/.test(params.previousReportId) ? params.previousReportId : undefined;
  const [photo, setPhoto] = useState<string | null>(null);
  const [fix, setFix] = useState<Fix | null>(null);
  const [category, setCategory] = useState<ReportCategory>("general");
  const [severity, setSeverity] = useState<Severity>("medium");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SendOutcome | "queued" | null>(null);

  const capture = useCallback(async () => {
    setError(null);
    try {
      const uri = await takePhoto();
      if (uri) setPhoto(uri);
    } catch (e) {
      setError(errorText(e));
    }
  }, [errorText]);

  // Locate while the camera is open: GPS is usually ready by the time the photo is.
  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") throw new PermissionError("location_denied");
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setFix({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy });
    })().catch((e) => setError(errorText(e)));
    void capture();
  }, [capture, errorText]);

  const place = fix ? communeAt(fix).name : null;

  async function submit() {
    if (!photo || !fix) return;
    setBusy(true);
    setError(null);
    try {
      const clientId = await enqueueReport({
        photoUri: photo,
        previousReportId,
        lat: fix.lat,
        lng: fix.lng,
        category,
        severity,
        note: note.trim() || undefined,
      });
      const outcome = (await flushReports()).get(clientId);
      if (outcome?.status === "dropped") {
        setError(errorText(new Error(outcome.error)));
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setResult(outcome ?? "queued");
      void utils.reports.invalidate();
      void utils.following.invalidate();
      void utils.me.get.invalidate();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    const duplicateId = typeof result === "object" && result.status === "duplicate" ? result.existingId : null;
    const queued = result === "queued";
    const sentId = typeof result === "object" && result.status === "sent" ? result.id : null;
    return (
      <Screen
        edges={["top", "bottom"]}
        footer={
          <>
            {sentId ? <Button label={t("following.viewReport")} onPress={() => router.replace(`/report/${sentId}`)} /> : null}
            {duplicateId ? (
              <Button label={t("report.viewExisting")} onPress={() => router.replace(`/report/${duplicateId}`)} />
            ) : null}
            <Button label={t("common.continue")} variant={duplicateId || sentId ? "secondary" : "primary"} onPress={() => router.back()} />
          </>
        }
      >
        <View className="items-center gap-5 pt-24">
          <IconTile
            size={88}
            tone={duplicateId ? "blue" : queued ? "amber" : "green"}
            icon={
              duplicateId ? (
                <Search color={colors.blue} size={40} />
              ) : queued ? (
                <CloudUpload color={colors.amber} size={40} />
              ) : (
                <PartyPopper color={colors.primary} size={40} />
              )
            }
          />
          <Text className="px-4 text-center text-[22px] font-extrabold leading-7 text-ink">
            {duplicateId ? t("report.duplicate") : queued ? t("report.queued") : t("report.sent")}
          </Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      edges={["top"]}
      footer={
        <>
          {error ? <Notice tone="red">{error}</Notice> : null}
          <Button label={t("report.submit")} onPress={submit} loading={busy} disabled={!photo || !fix} />
        </>
      }
    >
      <Header />
      <Title>{t(previousReportId ? "following.returnTitle" : "report.title")}</Title>
      {previousReportId ? <Notice>{t("following.returnExplain")}</Notice> : null}

      <Step n={1} title={t("reportX.stepPhoto")}>
        {photo ? (
          <View>
            <Image source={{ uri: photo }} style={{ height: 220, borderRadius: 24, backgroundColor: colors.border }} contentFit="cover" />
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
          <Pressable
            onPress={capture}
            className="h-52 items-center justify-center gap-3 rounded-[28px] bg-lime active:opacity-80"
          >
            <Emoji name="camera" size={72} />
            <Text className="text-[16px] font-bold text-ink">{t("report.takePhoto")}</Text>
          </Pressable>
        )}
      </Step>

      <Step n={2} title={t("reportX.stepPlace")}>
        <View className="flex-row items-center gap-3 rounded-[24px] bg-card p-3">
          <IconTile size={44} tone="red" icon={<MapPin color={colors.red} size={20} />} />
          {fix ? (
            <View className="flex-1">
              <Text className="text-[15px] font-bold text-ink">{place ? t("reportX.near", { place }) : "—"}</Text>
              <Text className="text-[13px] text-muted">
                {fix.accuracy ? t("reportX.autoDetected", { m: Math.round(fix.accuracy) }) : t("reportX.autoDetectedShort")}
              </Text>
            </View>
          ) : (
            <View className="flex-1 flex-row items-center gap-2">
              <ActivityIndicator color={colors.muted} size="small" />
              <Body muted>{t("report.locating")}</Body>
            </View>
          )}
        </View>
      </Step>

      <Step n={3} title={t("reportX.stepType")}>
        <View className="flex-row flex-wrap justify-between gap-y-2">
          {REPORT_CATEGORIES.map((c) => {
            const Icon = CATEGORY_ICON[c];
            const on = category === c;
            return (
              <Pressable
                key={c}
                onPress={() => setCategory(c)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                className={`w-[23.5%] items-center gap-1.5 rounded-[20px] px-1 py-3 ${on ? "bg-ink" : "bg-card"}`}
              >
                <Icon color={on ? colors.lime : colors.muted} size={26} strokeWidth={2.25} />
                <Text className={`text-[12px] font-bold ${on ? "text-white" : "text-muted"}`} numberOfLines={1}>
                  {t(`report.categories.${c}`)}
                </Text>
              </Pressable>
            );
          })}
          {/* Keeps the last row left-aligned under justify-between. */}
          <View className="w-[23.5%]" />
        </View>
      </Step>

      <Step n={4} title={t("reportX.stepSize")}>
        <Segmented
          options={SEVERITIES.map((s) => ({ value: s, label: t(`report.severities.${s}`) }))}
          value={severity}
          onChange={setSeverity}
        />
      </Step>

      <Field
        label={t("report.note")}
        placeholder={t("report.notePlaceholder")}
        value={note}
        onChangeText={setNote}
        maxLength={280}
      />
    </Screen>
  );
}
