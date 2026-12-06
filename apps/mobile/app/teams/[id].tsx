import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { TeamCampaigns } from "~/components/campaigns";
import { TeamSchedules } from "~/components/team-schedules";
import { TeamShare } from "~/components/teams";
import { Avatar, Body, Button, Card, Chip, Field, Header, Loading, Notice, Screen, Section, Text, Title } from "~/components/ui";
import { authClient } from "~/lib/auth";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";

type Confirmation = { kind: "leave" } | { kind: "remove" | "transfer"; membershipId: string; version: number; name: string; teamVersion: number };

export default function TeamDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = authClient.useSession(); const accountId = session.data?.user.id ?? null;
  const { t, errorText } = useI18n(); const utils = trpc.useUtils();
  const team = trpc.teams.get.useQuery({ id, accountId }, { enabled: !session.isPending });
  const [removed, setRemoved] = useState(false); const [past, setPast] = useState(false);
  const isOwner = team.data?.viewer.isOwner ?? false;
  const members = trpc.teams.members.useInfiniteQuery({ id, accountId, status: removed && isOwner ? "removed" : "active" }, { enabled: !session.isPending && Boolean(team.data), getNextPageParam: p => p.nextCursor ?? undefined });
  const cleanups = trpc.teams.cleanups.useInfiniteQuery({ id, scope: past ? "past" : "upcoming" }, { enabled: Boolean(team.data), getNextPageParam: p => p.nextCursor ?? undefined });
  const join = trpc.teams.join.useMutation(); const leave = trpc.teams.leave.useMutation();
  const manage = trpc.teams.manageMember.useMutation(); const transfer = trpc.teams.transfer.useMutation(); const update = trpc.teams.update.useMutation();
  const [selected, setSelected] = useState<string | null>(null); const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const [edit, setEdit] = useState<{ name: string; description: string; version: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = join.isPending || leave.isPending || manage.isPending || transfer.isPending || update.isPending;
  async function perform(action: () => Promise<unknown>) {
    setError(null);
    try { await action(); setConfirm(null); setEdit(null); setSelected(null); }
    catch (e) { setError(errorText(e)); }
    finally { await Promise.all([utils.teams.invalidate(), utils.schedules.invalidate(), utils.campaigns.invalidate()]); }
  }
  const d = team.data;
  function joinTeam() {
    if (!d) return;
    if (!accountId) { router.push({ pathname: "/sign-in", params: { returnTo: `/teams/${id}` } }); return; }
    if (d.viewer.needsOnboarding) { router.push({ pathname: "/onboarding", params: { returnTo: `/teams/${id}` } }); return; }
    void perform(() => join.mutateAsync({ id }));
  }
  if (session.isPending || team.isPending) return <Loading />;
  if (!d) return <Screen><Header /><Notice tone="red">{errorText(team.error)}</Notice><Button label={t("common.retry")} onPress={() => { void team.refetch(); }} /></Screen>;
  const roster = members.data?.pages.flatMap(p => p.items) ?? [];
  const events = cleanups.data?.pages.flatMap(p => p.items) ?? [];
  function confirmationPanel() {
    return confirm ? <Card className="gap-3"><Body>{confirm.kind === "leave" ? t("teams.leaveConfirm") : t(confirm.kind === "transfer" ? "teams.transferConfirm" : "teams.removeConfirm", { name: confirm.name })}</Body>
      <Button small label={t("teams.confirm")} loading={busy} onPress={() => { void perform(() => confirm.kind === "leave" ? leave.mutateAsync({ id }) : confirm.kind === "transfer" ? transfer.mutateAsync({ id, version: confirm.teamVersion, membershipId: confirm.membershipId }) : manage.mutateAsync({ id, membershipId: confirm.membershipId, version: confirm.version, action: "remove" })); }} />
      <Button small variant="ghost" label={t("teams.cancel")} disabled={busy} onPress={() => setConfirm(null)} /></Card> : null;
  }
  return <Screen footer={d.viewer.canOrganize ? <Button variant="lime" label={t("teams.organize")} onPress={() => router.push({ pathname: "/cleanup/new", params: { teamId: id } })} /> : !d.viewer.member && !d.viewer.removed ? <Button variant="lime" label={t("teams.join")} loading={busy} onPress={joinTeam} /> : undefined}>
    <Header title={t("teams.title")} /><View className="gap-2"><Title>{d.name}</Title><Text className="text-[15px] font-semibold text-lime-deep">{d.communityName}</Text></View>
    {d.description ? <Body>{d.description}</Body> : null}
    <View className="rounded-[28px] bg-lime p-5 gap-2"><Text className="font-display text-[28px] text-ink">{t("teams.members", { n: d.members })}</Text><Body>{t("teams.results", { n: d.verified, bags: d.bags })}</Body>{d.viewer.role ? <Text className="text-[13px] font-bold text-ink">{t("teams.joined")} · {t(`teams.${d.viewer.role}`)}</Text> : null}</View>
    <Body muted>{t("teams.separate")}</Body>
    {d.viewer.removed ? <Notice tone="amber">{t("teams.blocked")}</Notice> : null}
    {error || team.error ? <Notice tone="red">{error ?? errorText(team.error)}</Notice> : null}
    <TeamShare id={id} name={d.name} />
    {isOwner && !edit ? <Button small variant="secondary" label={t("teams.edit")} onPress={() => setEdit({ name: d.name, description: d.description, version: d.version })} /> : null}
    {isOwner && edit ? <Card className="gap-3"><Field label={t("teams.name")} value={edit.name} onChangeText={name => setEdit({ ...edit, name })} maxLength={80} editable={!busy} /><Field label={t("teams.description")} value={edit.description} onChangeText={description => setEdit({ ...edit, description })} multiline maxLength={500} editable={!busy} />
      <Button small label={t("teams.save")} loading={update.isPending} disabled={busy || edit.name.trim().length < 3} onPress={() => { void perform(() => update.mutateAsync({ id, ...edit })); }} /><Button small variant="ghost" disabled={busy} label={t("teams.cancel")} onPress={() => setEdit(null)} /></Card> : null}
    <TeamCampaigns teamId={id} accountId={accountId} canOrganize={d.viewer.canOrganize} />
    <TeamSchedules teamId={id} communityId={d.communityId} canOrganize={d.viewer.canOrganize} />
    <Section title={t("teams.members", { n: d.members })}>
      {isOwner ? <View className="flex-row flex-wrap gap-2"><Chip label={t("teams.member")} selected={!removed} onPress={() => { setRemoved(false); setSelected(null); }} /><Chip label={t("teams.removed")} selected={removed} onPress={() => { setRemoved(true); setSelected(null); }} /></View> : null}
      {members.error ? <Notice tone="red">{errorText(members.error)}</Notice> : null}
      {members.isPending ? <Loading /> : !roster.length && !members.error ? <Body muted>{t("teams.noMembers")}</Body> : null}
      {roster.map(m => <Card key={m.id} className="gap-3"><View className="flex-row items-center gap-3"><Avatar name={m.name} seed={m.userId} size={40} /><View className="flex-1"><Text className="text-[15px] font-bold text-ink">{m.name}</Text><Text className="text-[12px] text-muted">{t(`teams.${m.role}`)}</Text></View>{isOwner && m.role !== "owner" ? <Button small variant="ghost" label={t("teams.manage")} onPress={() => setSelected(selected === m.id ? null : m.id)} /> : null}</View>
        {isOwner && selected === m.id && m.role !== "owner" ? <View className="gap-2">{m.status === "removed" ? <Button small variant="secondary" label={t("teams.allow")} disabled={busy} onPress={() => { void perform(() => manage.mutateAsync({ id, membershipId: m.id, version: m.version, action: "allow" })); }} /> : <>
          <Button small variant="secondary" disabled={busy} label={t(m.role === "organizer" ? "teams.demote" : "teams.promote")} onPress={() => { void perform(() => manage.mutateAsync({ id, membershipId: m.id, version: m.version, action: m.role === "organizer" ? "member" : "organizer" })); }} />
          <Button small variant="secondary" disabled={busy} label={t("teams.transfer")} onPress={() => setConfirm({ kind: "transfer", membershipId: m.id, version: m.version, teamVersion: d.version, name: m.name })} />
          <Button small variant="ghost" disabled={busy} label={t("teams.remove")} onPress={() => setConfirm({ kind: "remove", membershipId: m.id, version: m.version, teamVersion: d.version, name: m.name })} />
        </>}</View> : null}
        {confirm && confirm.kind !== "leave" && confirm.membershipId === m.id ? confirmationPanel() : null}
      </Card>)}
      {members.hasNextPage ? <Button small variant="secondary" label={t("teams.more")} loading={members.isFetchingNextPage} onPress={() => { void members.fetchNextPage(); }} /> : null}
    </Section>
    <Section title={t("teams.upcoming")}>
      <View className="flex-row flex-wrap gap-2"><Chip label={t("teams.upcoming")} selected={!past} onPress={() => setPast(false)} /><Chip label={t("teams.past")} selected={past} onPress={() => setPast(true)} /></View>
      {cleanups.error ? <Notice tone="red">{errorText(cleanups.error)}</Notice> : null}
      {cleanups.isPending ? <Loading /> : !events.length && !cleanups.error ? <Body muted>{t("teams.noCleanups")}</Body> : null}
      {events.map(c => <View key={c.id} className="gap-2"><Pressable accessibilityRole="button" onPress={() => router.push(`/cleanup/${c.id}`)}><Card className="gap-2"><Text className="text-[18px] font-bold text-ink">{c.title}</Text><Body muted>{formatWhen(c.startsAt)}</Body><Text className="text-[13px] text-muted">{t("cleanup.organizedBy", { name: c.organizerName })}</Text><Text className="text-[13px] font-semibold text-ink">{t(`cleanup.status.${c.status}`)} · {t("homeX.going", { n: c.participants })}</Text></Card></Pressable>{d.viewer.canOrganize && c.status === "planned" ? <Button small variant="secondary" label={t("campaigns.prepare")} onPress={() => router.push({ pathname: "/campaigns/new", params: { cleanupId: c.id } })} /> : null}</View>)}
      {cleanups.hasNextPage ? <Button small variant="secondary" label={t("teams.more")} loading={cleanups.isFetchingNextPage} onPress={() => { void cleanups.fetchNextPage(); }} /> : null}
    </Section>
    {isOwner ? <Body muted>{t("teams.ownerHint")}</Body> : d.viewer.member ? <Button small variant="ghost" disabled={busy} label={t("teams.leave")} onPress={() => setConfirm({ kind: "leave" })} /> : null}
    {confirm?.kind === "leave" ? confirmationPanel() : null}
    <Button small variant="ghost" label={t("teams.refresh")} onPress={() => { void utils.teams.invalidate(); void utils.schedules.invalidate(); }} />
  </Screen>;
}
