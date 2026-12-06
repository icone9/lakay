import { communeAt } from "@lakay/db/places";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { LakayMap } from "~/components/map/lakay-map";
import { Text } from "~/components/text";
import { Button, Chip, Field, Header, Notice, Screen, Section, Title } from "~/components/ui";
import { formatDay } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { type Coords, currentPosition } from "~/lib/location";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

const HOURS = [6, 7, 8, 9, 10, 11, 14, 15, 16, 17];

/** Haiti wall-clock (UTC−5, UTC−4 in summer) → epoch ms, without a date library. */
function haitiTime(daysAhead: number, hour: number): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Port-au-Prince",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZoneName: "shortOffset",
  }).formatToParts(new Date(Date.now() + daysAhead * 86_400_000));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const offsetHours = Number((part("timeZoneName").replace("GMT", "") || "-5").split(":")[0]);
  return Date.UTC(Number(part("year")), Number(part("month")) - 1, Number(part("day")), hour - offsetHours);
}

export default function NewCleanup() {
  const { t, errorText } = useI18n();
  const params = useLocalSearchParams<{ reportId?: string; lat?: string; lng?: string; teamId?: string }>();
  const fromReport = params.reportId && params.lat && params.lng ? { lat: Number(params.lat), lng: Number(params.lng) } : null;

  const me = trpc.me.get.useQuery();
  const myTeams = trpc.teams.mine.useQuery({ accountId: me.data?.id ?? "" }, { enabled: Boolean(me.data?.id) });
  const organizing = myTeams.data?.filter(team => team.role === "owner" || team.role === "organizer") ?? [];
  const [teamId, setTeamId] = useState<string | undefined>(params.teamId);
  const teamValid = !teamId || organizing.some(team => team.id === teamId);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [day, setDay] = useState(1);
  const [hour, setHour] = useState(8);
  const [coords, setCoords] = useState<Coords | null>(fromReport);
  const [locError, setLocError] = useState<string | null>(null);
  const create = trpc.cleanups.create.useMutation();
  const utils = trpc.useUtils();

  useEffect(() => {
    if (fromReport) return;
    currentPosition()
      .then(setCoords)
      .catch((e) => setLocError(errorText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startsAt = useMemo(() => haitiTime(day, hour), [day, hour]);
  const inPast = startsAt < Date.now();
  const place = coords ? communeAt(coords).name : null;

  async function submit() {
    if (!coords || !teamValid) return;
    try {
    const { id } = await create.mutateAsync({
      title: title.trim(),
      description: description.trim() || undefined,
      lat: coords.lat,
      lng: coords.lng,
      startsAt,
      reportId: params.reportId,
      teamId,
    });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    void utils.cleanups.invalidate();
    void utils.reports.invalidate();
    void utils.teams.invalidate();
    router.replace(`/cleanup/${id}`);
    } catch { /* The mutation error is shown in the footer. */ }
  }

  const days = Array.from({ length: 7 }, (_, n) => ({
    n,
    label:
      n === 0 ? t("cleanupNew.today") : n === 1 ? t("cleanupNew.tomorrow") : formatDay(Date.now() + n * 86_400_000),
  }));

  return (
    <Screen
      edges={["top"]}
      footer={
        <>
          {locError ? <Notice tone="red">{locError}</Notice> : null}
          {inPast ? <Notice tone="red">{t("errors.starts_in_past")}</Notice> : null}
          {create.error ? <Notice tone="red">{errorText(create.error)}</Notice> : null}
          <Button
            label={t("cleanupNew.create")}
            onPress={submit}
            loading={create.isPending}
            disabled={!coords || title.trim().length < 3 || inPast || !teamValid}
          />
        </>
      }
    >
      <Header />
      <Title>{t("cleanupNew.title")}</Title>

      <Section title={t("teams.cleanupTeam")}>
        <View className="flex-row flex-wrap gap-2"><Chip label={t("teams.personal")} selected={!teamId} onPress={() => setTeamId(undefined)} />
          {organizing.map(team => <Chip key={team.id} label={team.name} selected={teamId === team.id} onPress={() => setTeamId(team.id)} />)}
        </View>
        {!teamValid && !myTeams.isPending ? <Notice tone="red">{t("teams.selectionInvalid")}</Notice> : null}
        {myTeams.error ? <Notice tone="red">{errorText(myTeams.error)}</Notice> : null}
      </Section>
      <Field label={t("cleanupNew.name")} placeholder={t("cleanupNew.namePlaceholder")} value={title} onChangeText={setTitle} maxLength={80} />
      <Field
        label={t("cleanupNew.description")}
        placeholder={t("cleanupNew.descriptionPlaceholder")}
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={1000}
        style={{ minHeight: 96, paddingTop: 14, textAlignVertical: "top" }}
      />

      <Section title={t("cleanupNew.when")}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-5" className="-mr-5">
          {days.map((d) => (
            <Chip key={d.n} label={d.label} selected={day === d.n} onPress={() => setDay(d.n)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-5" className="-mr-5">
          {HOURS.map((h) => (
            <Chip key={h} label={`${h}:00`} selected={hour === h} onPress={() => setHour(h)} />
          ))}
        </ScrollView>
      </Section>

      <Section title={t("cleanupNew.where")}>
        <View className="overflow-hidden rounded-[28px] bg-card">
          {coords ? (
            <LakayMap
              style={{ height: 150 }}
              center={coords}
              zoom={16}
              interactive={false}
              pins={[{ id: "site", lat: coords.lat, lng: coords.lng, color: colors.blue, icon: "users" }]}
            />
          ) : (
            <View style={{ height: 150 }} className="bg-border" />
          )}
          <View className="px-4 py-3">
            <Text className="text-[15px] font-bold text-ink">{place ? t("reportX.near", { place }) : "…"}</Text>
            <Text className="text-[13px] text-muted">{fromReport ? t("cleanupNew.fromHotspot") : t("cleanupNew.hereNow")}</Text>
          </View>
        </View>
      </Section>
    </Screen>
  );
}
