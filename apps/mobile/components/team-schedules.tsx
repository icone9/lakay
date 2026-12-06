import { communeAt, communeBySlug } from "@lakay/db/places";
import { haitiDate, nextOccurrences, validRule, type RecurrenceRule } from "@lakay/db/recurrence";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@lakay/api/src/routers";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { View } from "react-native";
import { currentPosition } from "~/lib/location";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { newClientId } from "~/lib/queue-policy";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";
import { LakayMap, type LakayMapHandle } from "./map/lakay-map";
import { Body, Button, Card, Chip, Field, Loading, Notice, Section, Text } from "./ui";

type Schedule = inferRouterOutputs<AppRouter>["schedules"]["list"][number];
type Draft = RecurrenceRule & { title: string; description: string; meetingPoint: string; lat: number; lng: number };
const weekdays = [0, 1, 2, 3, 4, 5, 6] as const;
const weeks = [1, 2, 3, 4, -1] as const;
const weekKey = { 1: "w1", 2: "w2", 3: "w3", 4: "w4", [-1]: "last" } as const;
function useScheduleText() {
  const { t } = useI18n();
  return (s: RecurrenceRule) => s.frequency === "weekly" ? t("schedules.weeklySummary", { day: t(`schedules.days.d${s.weekday as typeof weekdays[number]}`), time: s.time })
    : t("schedules.monthlySummary", { day: t(`schedules.days.d${s.weekday as typeof weekdays[number]}`), week: t(`schedules.weeks.${weekKey[s.weekOfMonth as typeof weeks[number]]}`), time: s.time });
}

export function TeamSchedules({ teamId, communityId, canOrganize }: { teamId: string; communityId: string; canOrganize: boolean }) {
  const { t, errorText } = useI18n();
  const query = trpc.schedules.list.useQuery({ teamId });
  const [creating, setCreating] = useState(false);
  const utils = trpc.useUtils();
  return <Section title={t("schedules.title")}>
    <Body muted>{t("schedules.intro")}</Body>
    {query.error ? <><Notice tone="red">{errorText(query.error)}</Notice><Button small variant="secondary" label={t("common.retry")} onPress={() => { void query.refetch(); }} /></> : null}
    {query.isPending ? <Loading /> : query.data?.length === 0 ? <Body muted>{t("schedules.empty")}</Body> : null}
    {canOrganize && !creating ? <Button small variant="secondary" label={t("schedules.create")} onPress={() => setCreating(true)} /> : null}
    {canOrganize && creating ? <Card className="gap-4"><ScheduleEditor teamId={teamId} communityId={communityId} onClose={() => setCreating(false)} /></Card> : null}
    {query.data?.map(s => <ScheduleCard key={s.id} schedule={s} communityId={communityId} canOrganize={canOrganize} onChanged={() => utils.schedules.invalidate()} />)}
  </Section>;
}

function ScheduleCard({ schedule: s, communityId, canOrganize, onChanged }: { schedule: Schedule; communityId: string; canOrganize: boolean; onChanged: () => Promise<void> }) {
  const { t, errorText } = useI18n(); const summary = useScheduleText(); const utils = trpc.useUtils();
  const [editing, setEditing] = useState(false); const [ending, setEnding] = useState(false);
  const [preview, setPreview] = useState<{ date: string; startsAt: number; version: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const status = trpc.schedules.setStatus.useMutation(); const publish = trpc.schedules.publish.useMutation();
  const [working, setWorking] = useState(false);
  const busy = working || status.isPending || publish.isPending;
  async function changeStatus(next: "active" | "paused" | "ended") {
    setError(null); setWorking(true);
    try { await status.mutateAsync({ id: s.id, version: s.version, status: next }); setEnding(false); setPreview(null); }
    catch (e) { setError(errorText(e)); }
    finally { await onChanged(); setWorking(false); }
  }
  async function publishDate() {
    if (!preview) return;
    setError(null); setWorking(true);
    try {
      const cleanup = await publish.mutateAsync({ id: s.id, version: preview.version, date: preview.date });
      await Promise.all([utils.schedules.invalidate(), utils.teams.invalidate(), utils.cleanups.invalidate()]);
      setPreview(null); router.push(`/cleanup/${cleanup.id}`);
    } catch (e) { setError(errorText(e)); await onChanged(); }
    finally { setWorking(false); }
  }
  return <Card className="gap-4">
    <View className="gap-1"><Text className="font-display text-[22px] leading-[27px] text-ink">{s.title}</Text><Text className="text-[14px] font-bold text-lime-deep">{summary(s)}</Text><Body muted>{s.meetingPoint} · {communeAt(s).name}</Body></View>
    <Text className="text-[12px] font-bold text-muted">{t(s.status === "paused" ? "schedules.paused" : "schedules.active")} · {t("schedules.preview")}</Text>
    {s.occurrences.map(o => <View key={o.date} className="gap-2 border-t border-border pt-3">
      <Text className="text-[15px] font-bold text-ink">{formatWhen(o.cleanup?.startsAt ?? o.startsAt)}</Text>
      {o.cleanup ? <><Body muted>{t("schedules.published", { status: t(`cleanup.status.${o.cleanup.status}`) })}</Body><Button small variant="secondary" label={t("schedules.open")} onPress={() => router.push(`/cleanup/${o.cleanup!.id}`)} /></> : canOrganize && s.status === "active" && o.publishable ? <Button small variant="secondary" label={t("schedules.prepare")} disabled={busy} onPress={() => { setPreview({ date: o.date, startsAt: o.startsAt, version: s.version }); setEnding(false); setError(null); }} /> : canOrganize && s.status === "active" && !o.publishable ? <Body muted>{t("schedules.tooFarAhead")}</Body> : null}
    </View>)}
    {!s.occurrences.length ? <Body muted>{t("schedules.none")}</Body> : null}
    {canOrganize && preview ? <View className="gap-3 rounded-2xl bg-lime p-4"><Text className="text-[18px] font-bold text-ink">{s.title}</Text><Body>{formatWhen(preview.startsAt)} · {s.meetingPoint}</Body>{s.description ? <Body>{s.description}</Body> : null}<Body>{t("schedules.publishHint")}</Body><Body>{t("teams.separate")}</Body><Button small label={t("schedules.publish")} loading={publish.isPending} disabled={busy || preview.version !== s.version || s.status !== "active"} onPress={publishDate} /><Button small variant="ghost" label={t("schedules.cancel")} disabled={busy} onPress={() => setPreview(null)} /></View> : null}
    {error ? <Notice tone="red">{error}</Notice> : null}
    {canOrganize && !editing ? <View className="gap-2"><Button small variant="secondary" label={t("schedules.edit")} disabled={busy} onPress={() => { setEditing(true); setPreview(null); }} /><Button small variant="secondary" label={t(s.status === "active" ? "schedules.pause" : "schedules.resume")} disabled={busy} onPress={() => { void changeStatus(s.status === "active" ? "paused" : "active"); }} /><Button small variant="ghost" label={t("schedules.endSchedule")} disabled={busy} onPress={() => { setEnding(true); setPreview(null); }} /></View> : null}
    {canOrganize && ending ? <View className="gap-3"><Body>{t("schedules.endConfirm")}</Body><Button small label={t("schedules.confirm")} loading={status.isPending} disabled={busy} onPress={() => { void changeStatus("ended"); }} /><Button small variant="ghost" label={t("schedules.cancel")} disabled={busy} onPress={() => setEnding(false)} /></View> : null}
    {canOrganize && editing ? <ScheduleEditor teamId={s.teamId} communityId={communityId} initial={s} onClose={() => setEditing(false)} /> : null}
  </Card>;
}

function ScheduleEditor({ teamId, communityId, initial, onClose }: { teamId: string; communityId: string; initial?: Schedule; onClose: () => void }) {
  const { t, errorText } = useI18n(); const utils = trpc.useUtils();
  const [clientId] = useState(newClientId);
  const [draft, setDraft] = useState<Draft>(() => initial ? { ...initial } : { title: "", description: "", meetingPoint: "", frequency: "weekly", weekday: 6, weekOfMonth: 1, time: "08:00", startDate: haitiDate(), endDate: null, lat: 0, lng: 0 });
  const [version] = useState(initial?.version);
  const [coords, setCoords] = useState(initial ? { lat: initial.lat, lng: initial.lng } : null);
  const center = initial ?? communeBySlug(communityId) ?? { lat: 18.5446, lng: -72.3029 };
  const [candidate, setCandidate] = useState({ lat: center.lat, lng: center.lng });
  const map = useRef<LakayMapHandle>(null);
  const [error, setError] = useState<string | null>(null); const [locating, setLocating] = useState(false);
  const create = trpc.schedules.create.useMutation(); const update = trpc.schedules.update.useMutation();
  const busy = create.isPending || update.isPending || locating;
  const patch = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(d => ({ ...d, [key]: value }));
  const valid = validRule(draft) && draft.title.trim().length >= 3 && draft.meetingPoint.trim().length >= 3 && Boolean(coords);
  const preview = nextOccurrences(draft);
  async function gps() {
    setLocating(true); setError(null);
    try { const position = await currentPosition(); setCoords(position); setCandidate(position); map.current?.flyTo(position, 16); }
    catch (e) { setError(errorText(e)); }
    finally { setLocating(false); }
  }
  async function save() {
    if (!valid || !coords) return;
    setError(null);
    try {
      const values = { ...draft, ...coords, weekOfMonth: draft.weekOfMonth as 1 | 2 | 3 | 4 | -1 };
      if (initial && version) await update.mutateAsync({ ...values, id: initial.id, version });
      else await create.mutateAsync({ ...values, teamId, clientId });
      await utils.schedules.invalidate(); onClose();
    } catch (e) { setError(errorText(e)); void utils.schedules.invalidate(); }
  }
  return <View className="gap-4">
    <Text className="font-display text-[23px] text-ink">{t(initial ? "schedules.edit" : "schedules.create")}</Text>
    <Field style={{ backgroundColor: colors.background }} label={t("cleanupNew.name")} value={draft.title} maxLength={80} onChangeText={v => patch("title", v)} editable={!busy} />
    <Field style={{ backgroundColor: colors.background }} label={t("cleanupNew.description")} value={draft.description} maxLength={700} multiline onChangeText={v => patch("description", v)} editable={!busy} />
    <View className="flex-row flex-wrap gap-2"><Chip label={t("schedules.weekly")} selected={draft.frequency === "weekly"} onPress={() => { if (!busy) patch("frequency", "weekly"); }} /><Chip label={t("schedules.monthly")} selected={draft.frequency === "monthly"} onPress={() => { if (!busy) patch("frequency", "monthly"); }} /></View>
    <Body>{t("schedules.weekday")}</Body><View className="flex-row flex-wrap gap-2">{weekdays.map(day => <Chip key={day} label={t(`schedules.days.d${day}`)} selected={draft.weekday === day} onPress={() => { if (!busy) patch("weekday", day); }} />)}</View>
    {draft.frequency === "monthly" ? <><Body>{t("schedules.ordinal")}</Body><View className="flex-row flex-wrap gap-2">{weeks.map(week => <Chip key={week} label={t(`schedules.weeks.${weekKey[week]}`)} selected={draft.weekOfMonth === week} onPress={() => { if (!busy) patch("weekOfMonth", week); }} />)}</View></> : null}
    <Field style={{ backgroundColor: colors.background }} label={t("schedules.time")} value={draft.time} onChangeText={v => patch("time", v)} maxLength={5} placeholder="08:00" editable={!busy} />
    <Field style={{ backgroundColor: colors.background }} label={t("schedules.start")} value={draft.startDate} onChangeText={v => patch("startDate", v)} maxLength={10} placeholder="2026-12-06" editable={!busy} />
    <Field style={{ backgroundColor: colors.background }} label={t("schedules.end")} value={draft.endDate ?? ""} onChangeText={v => patch("endDate", v || null)} maxLength={10} placeholder="2027-06-30" editable={!busy} />
    {!validRule(draft) ? <Notice tone="amber">{t("errors.schedule_invalid")}</Notice> : null}
    <Field style={{ backgroundColor: colors.background }} label={t("schedules.meeting")} value={draft.meetingPoint} placeholder={t("schedules.meetingHint")} maxLength={120} onChangeText={v => patch("meetingPoint", v)} editable={!busy} />
    <Body>{t("schedules.where")}</Body><Body muted>{t("schedules.mapHint")}</Body>
    <View className="overflow-hidden rounded-2xl"><LakayMap ref={map} center={center} zoom={16} style={{ height: 220 }} pins={coords ? [{ id: "meeting", ...coords, color: colors.ink, icon: "users" }] : []} onRegionChange={b => setCandidate({ lat: (b.minLat + b.maxLat) / 2, lng: (b.minLng + b.maxLng) / 2 })} /><View pointerEvents="none" className="absolute inset-0 items-center justify-center"><Text className="text-[36px] text-ink">＋</Text></View></View>
    <Button small variant="secondary" label={t("schedules.chooseLocation")} disabled={busy} onPress={() => setCoords(candidate)} /><Button small variant="ghost" label={t("schedules.gps")} loading={locating} disabled={busy} onPress={gps} />
    {coords ? <Text className="text-[13px] font-bold text-lime-deep">{t("schedules.locationChosen", { place: communeAt(coords).name })}</Text> : null}
    <View className="gap-2 rounded-2xl bg-surface p-4"><Text className="text-[14px] font-bold text-ink">{t("schedules.preview")}</Text>{preview.map(o => <Body key={o.date}>{formatWhen(o.startsAt)}</Body>)}{!preview.length ? <Body muted>{t("schedules.none")}</Body> : null}<Body muted>{t("schedules.dst")}</Body></View>
    <Body muted>{t(initial ? "schedules.unchanged" : "schedules.separate")}</Body>
    {error ? <Notice tone="red">{error}</Notice> : null}
    <Button small label={t("schedules.save")} loading={create.isPending || update.isPending} disabled={!valid || busy} onPress={save} /><Button small variant="ghost" label={t("schedules.cancel")} disabled={busy} onPress={onClose} />
  </View>;
}
