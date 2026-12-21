import { CleanupCampaignLink } from "~/components/campaigns";
import type { DisposalMethod } from "@lakay/db/constants";
import { communeAt } from "@lakay/db/places";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { CalendarDays, Check, ChevronLeft, MapPin, Share2 } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, Share, View } from "react-native";
import { LakayMap } from "~/components/map/lakay-map";
import { SafeAreaView } from "react-native-safe-area-context";
import { CleanupCoordination } from "~/components/cleanup-coordination";
import { CleanupInvitation } from "~/components/cleanup-invitation";
import { CleanupReminderControl } from "~/components/reminders";
import { getApiUrl } from "~/lib/config";
import { Celebration } from "~/components/celebration";
import { Emoji, type EmojiName } from "~/components/emoji";
import { ShareImpactButton } from "~/components/share-card";
import { SITE_KIND_EMOJI, SiteBadge } from "~/components/sites";
import { Text } from "~/components/text";
import {
  Avatar,
  AvatarStack,
  Body,
  Button,
  Card,
  Divider,
  Field,
  Loading,
  Notice,
  Pill,
  Row,
  Section,
  Stat,
} from "~/components/ui";
import { resolveMediaUrl } from "~/lib/config";
import { formatDistance, formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { currentPosition } from "~/lib/location";
import { takePhoto, uploadPhoto } from "~/lib/photos";
import { requestPushPermission } from "~/lib/push";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

const TONE = {
  planned: "blue",
  active: "amber",
  submitted: "amber",
  verified: "green",
  rejected: "muted",
  cancelled: "muted",
} as const;

export default function CleanupDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, errorText } = useI18n();
  const utils = trpc.useUtils();
  const cleanup = trpc.cleanups.get.useQuery({ id });
  const [bags, setBags] = useState("");
  const [disposal, setDisposal] = useState<{ method: DisposalMethod; siteId?: string } | null>(null);
  // Where the bags can go: only needed while the organizer is finishing up.
  const d = cleanup.data;
  const pickingDisposal = Boolean(d?.viewer.isOrganizer && d.status === "active");
  const disposalSites = trpc.sites.nearby.useQuery(
    { lat: d?.lat ?? 0, lng: d?.lng ?? 0, stage: "active" },
    { enabled: pickingDisposal },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onDone = () => {
    void utils.cleanups.invalidate();
    void utils.coordination.invalidate();
    void utils.teams.invalidate();
    void utils.schedules.invalidate();
    void utils.campaigns.invalidate();
    void utils.me.invalidate();
    void utils.leaderboard.invalidate();
  };
  const join = trpc.cleanups.join.useMutation({ onSuccess: onDone });
  const leave = trpc.cleanups.leave.useMutation({ onSuccess: onDone });
  const start = trpc.cleanups.start.useMutation({ onSuccess: onDone });
  const submit = trpc.cleanups.submit.useMutation({ onSuccess: onDone });
  const confirm = trpc.cleanups.confirm.useMutation({ onSuccess: onDone });
  const cancel = trpc.cleanups.cancel.useMutation({ onSuccess: onDone });

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  /** Proof for the organizer's steps: a fresh camera photo, taken here, now. */
  const evidence = async () => {
    const uri = await takePhoto();
    if (!uri) return null;
    const pos = await currentPosition();
    const { id: photoId } = await uploadPhoto(uri, pos);
    return { photoId, ...pos };
  };

  if (cleanup.isPending) return <Loading />;
  if (cleanup.error) {
    return (
      <SafeAreaView className="flex-1 bg-background p-5">
        <Notice tone="red">{errorText(cleanup.error)}</Notice>
      </SafeAreaView>
    );
  }

  const c = cleanup.data;
  const v = c.viewer;
  if (v.needsOnboarding) return <Redirect href={{ pathname: "/onboarding", params: { returnTo: `/cleanup/${c.id}` } }} />;
  const people = c.participants.length;
  const place = communeAt(c).name;
  // While it's happening, the hero is the problem being fixed.
  const hero = c.beforeUrl ?? c.reportPhotoUrl;
  const canConfirm = v.joined && !v.isOrganizer && !v.confirmed && (c.status === "active" || c.status === "submitted");

  // The single next step for this viewer, pinned to the bottom of the screen.
  let action: ReactNode = null;
  if (!v.signedIn && (c.status === "planned" || c.status === "active")) {
    action = <Button label={t("cleanup.signInToJoin")} onPress={() => router.push({ pathname: "/sign-in", params: { returnTo: `/cleanup/${c.id}` } })} />;
  } else if (v.isOrganizer && c.status === "planned") {
    action = (
      <Button
        label={t("cleanup.takeBefore")}
        loading={busy}
        onPress={() =>
          run(async () => {
            const proof = await evidence();
            if (proof) await start.mutateAsync({ id: c.id, ...proof });
          })
        }
      />
    );
  } else if (v.isOrganizer && c.status === "active") {
    action = (
      <Button
        label={t("cleanup.takeAfter")}
        loading={busy}
        disabled={bags === "" || !disposal}
        onPress={() =>
          run(async () => {
            const proof = await evidence();
            if (proof && disposal) {
              await submit.mutateAsync({
                id: c.id,
                bagsCollected: Number(bags),
                disposal: disposal.method,
                disposalSiteId: disposal.siteId,
                ...proof,
              });
            }
          })
        }
      />
    );
  } else if (canConfirm) {
    action = (
      <Button
        label={t("cleanup.confirm")}
        loading={busy}
        onPress={() =>
          run(async () => {
            const pos = await currentPosition();
            await confirm.mutateAsync({ id: c.id, ...pos });
          })
        }
      />
    );
  } else if (!v.joined && (c.status === "planned" || c.status === "active")) {
    action = <Button label={t("cleanup.join")} loading={busy} onPress={() => run(async () => {
      await join.mutateAsync({ id: c.id });
      // Joining is when notifications start to matter ("confirm you were there").
      void requestPushPermission().catch(() => undefined);
    })} />;
  } else if (c.status === "verified") {
    action = (
      <ShareImpactButton title={c.title} people={people} bags={c.bagsCollected ?? 0} beforeUrl={c.beforeUrl} afterUrl={c.afterUrl} />
    );
  }

  const hint =
    v.isOrganizer && c.status === "planned"
      ? t("cleanup.startHint")
      : v.isOrganizer && c.status === "active"
        ? t("cleanup.submitHint")
        : canConfirm
          ? t("cleanup.confirmHint")
          : null;

  return (
    <KeyboardAvoidingView className="flex-1 bg-background" behavior={Platform.OS === "web" ? undefined : "padding"}>
      <SafeAreaView edges={action ? ["top"] : ["top", "bottom"]} style={{ flex: 1 }}>
        <ScrollView
          contentContainerClassName="pb-8"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={cleanup.isRefetching} onRefresh={async () => { await Promise.all([cleanup.refetch(), utils.coordination.invalidate()]); }} tintColor={colors.primary} />}
        >
          {c.status === "verified" ? (
            <View className="px-5 pt-14">
              <Celebration
                title={c.title}
                people={people}
                bags={c.bagsCollected ?? 0}
                beforeUrl={c.beforeUrl}
                afterUrl={c.afterUrl}
                pointsEarned={v.pointsEarned}
              />
            </View>
          ) : hero ? (
            <Image source={{ uri: resolveMediaUrl(hero) }} style={{ height: 300, backgroundColor: colors.border }} contentFit="cover" />
          ) : (
            <LakayMap
                style={{ height: 260 }}
                center={c}
                zoom={16}
                interactive={false}
                pins={[{ id: "site", lat: c.lat, lng: c.lng, color: colors.blue, icon: "users" }]}
              />
          )}

          <View className={`gap-5 bg-background px-5 pt-6 ${c.status === "verified" ? "" : "-mt-7 rounded-t-3xl"}`}>
            {c.status !== "verified" ? (
              <View className="gap-2">
                <Pill label={t(`cleanup.status.${c.status}`)} tone={TONE[c.status]} />
                <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-ink">{c.title}</Text>
              </View>
            ) : null}

            <Card className="py-1">
              <Row icon={<CalendarDays color={colors.muted} size={20} />} title={formatWhen(c.startsAt)} />
              <Divider />
              <Row icon={<MapPin color={colors.muted} size={20} />} title={place ? t("cleanupX.place", { place }) : "—"} />
              <Divider />
              <Row
                icon={<Avatar name={c.organizerName} seed={c.organizerId} size={32} />}
                title={t("cleanup.organizedBy", { name: c.organizerName || "—" })}
              />
              {c.scheduleId ? <Notice>{t("schedules.title")}</Notice> : null}
              {c.team ? <><Divider /><Row title={c.team.name} subtitle={t("teams.title")} onPress={() => router.push(`/teams/${c.team!.id}`)} /></> : null}
              {c.team ? <CleanupCampaignLink cleanupId={c.id} canPrepare={v.isOrganizer && c.status === "planned"} /> : null}
              {c.disposal ? (
                <>
                  <Divider />
                  {c.disposalSite ? (
                    <Row
                      icon={<Emoji name={SITE_KIND_EMOJI[c.disposalSite.kind]} size={30} />}
                      title={c.disposalSite.name}
                      subtitle={t("disposal.wentTo")}
                      onPress={() => router.push(`/sites/${c.disposalSite!.id}`)}
                    />
                  ) : (
                    <Row
                      icon={<Emoji name={c.disposal === "truck" ? "deliveryTruck" : "hourglassNotDone"} size={30} />}
                      title={c.disposal === "truck" ? t("disposal.wentTruck") : t("disposal.wentWaiting")}
                      subtitle={c.disposal === "waiting" ? t("coordination.atSubmission") : undefined}
                    />
                  )}
                </>
              ) : null}
            </Card>

            <CleanupCoordination key={c.id} cleanup={c} />

            {(c.status === "planned" || c.status === "active") ? <CleanupInvitation cleanup={c} place={place} /> : null}
            {v.joined ? <CleanupReminderControl cleanup={c} /> : null}
            {c.reviewReason ? <Notice tone="red">{t("admin.reasonGiven", { reason: c.reviewReason })}</Notice> : null}

            {pickingDisposal ? (
              <Section title={t("disposal.question")}>
                <View className="gap-2">
                  <Body muted>{t("disposal.why")}</Body>
                  {(disposalSites.data ?? []).slice(0, 4).map((site) => (
                    <DisposalOption
                      key={site.id}
                      selected={disposal?.siteId === site.id}
                      icon={<SiteBadge kind={site.kind} size={40} />}
                      title={site.name}
                      subtitle={`${t(`sites.kinds.${site.kind}`)} · ${formatDistance(site.distanceM)}`}
                      onPress={() => setDisposal({ method: "site", siteId: site.id })}
                    />
                  ))}
                  <DisposalOption
                    selected={disposal?.method === "truck"}
                    icon={<Emoji name="deliveryTruck" size={34} />}
                    title={t("disposal.truck")}
                    onPress={() => setDisposal({ method: "truck" })}
                  />
                  <DisposalOption
                    selected={disposal?.method === "waiting"}
                    icon={<Emoji name="hourglassNotDone" size={34} />}
                    title={t("disposal.waiting")}
                    onPress={() => setDisposal({ method: "waiting" })}
                  />
                  {disposal?.method === "waiting" ? (
                    <Notice tone="amber">{t("disposal.waitingHint")}</Notice>
                  ) : null}
                  {disposal?.method === "waiting" ? (
                    <Button small variant="secondary" label={t("disposal.addSite")} onPress={() => router.push("/sites/new")} />
                  ) : null}
                </View>
              </Section>
            ) : null}

            {c.status !== "verified" ? (
              <View className="flex-row gap-2">
                <StatTile emoji="peopleHugging" value={people} label={t("cleanupX.joining")} tone="bg-cyan" />
                <StatTile emoji="checkMarkButton" value={`${c.confirmations}/${c.confirmationsNeeded}`} label={t("cleanupX.confirmations")} tone="bg-lime" />
                <StatTile emoji="shoppingBags" value={c.bagsCollected ?? "—"} label={t("cleanupX.bags")} tone="bg-orange" />
              </View>
            ) : null}

            {c.description ? (
              <Section title={t("cleanupX.mission")}>
                <Body>{c.description}</Body>
              </Section>
            ) : null}

            {c.status === "submitted" && c.beforeUrl && c.afterUrl ? (
              <View className="flex-row gap-2">
                <Shot label={t("cleanup.before")} url={c.beforeUrl} />
                <Shot label={t("cleanup.after")} url={c.afterUrl} />
              </View>
            ) : null}

            {c.status === "submitted" ? (
              <Notice tone="amber">{t("cleanup.waiting", { n: c.confirmations, total: c.confirmationsNeeded })}</Notice>
            ) : null}
            {v.confirmed ? <Notice tone="green">{t("cleanup.confirmed")}</Notice> : null}
            {v.joined && !v.isOrganizer && c.status === "planned" ? <Notice tone="green">{t("cleanup.joinedNote")}</Notice> : null}

            <Section title={t("cleanup.participants", { n: people })} action={<AvatarStack people={c.participants.map((p) => ({ id: p.userId, name: p.name }))} max={4} />}>
              <Card className="py-1">
                {c.participants.map((p, i) => (
                  <View key={p.userId}>
                    {i > 0 ? <Divider /> : null}
                    <Row
                      icon={<Avatar name={p.name} seed={p.userId} size={36} />}
                      title={p.name || "—"}
                      trailing={
                        p.confirmed || p.userId === c.organizerId ? (
                          <View className="h-6 w-6 items-center justify-center rounded-full bg-primary">
                            <Check color="#fff" size={14} strokeWidth={3} />
                          </View>
                        ) : null
                      }
                    />
                  </View>
                ))}
              </Card>
            </Section>

            {v.joined && !v.isOrganizer && c.status === "planned" ? (
              <Button label={t("cleanup.leave")} variant="ghost" onPress={() => run(() => leave.mutateAsync({ id: c.id }))} />
            ) : null}
            {v.isOrganizer && (c.status === "planned" || c.status === "active") ? (
              <Button
                label={t("cleanup.cancel")}
                variant="danger"
                onPress={() =>
                  Alert.alert(t("cleanup.cancel"), t("cleanup.cancelConfirm"), [
                    { text: t("common.cancel"), style: "cancel" },
                    { text: "OK", style: "destructive", onPress: () => run(() => cancel.mutateAsync({ id: c.id })) },
                  ])
                }
              />
            ) : null}
          </View>
        </ScrollView>
      </SafeAreaView>

      {/* Floating top controls */}
      <SafeAreaView edges={["top"]} className="absolute left-0 right-0 top-0" pointerEvents="box-none">
        <View className="flex-row justify-between px-4" pointerEvents="box-none">
        <RoundButton label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}>
          <ChevronLeft color={colors.ink} size={24} />
        </RoundButton>
        <RoundButton
          label={t("common.share")}
          onPress={() => { void Share.share({ message: `${c.title} — ${formatWhen(c.startsAt)}\n${place}\n${getApiUrl()}/invite/${encodeURIComponent(c.id)}` }).catch(() => setError(t("invitations.copyManually"))); }}
        >
          <Share2 color={colors.ink} size={20} />
        </RoundButton>
        </View>
      </SafeAreaView>

      {action ? (
        <SafeAreaView edges={["bottom"]} className="border-t border-border bg-card">
          <View className="gap-2 px-5 pb-2 pt-3">
            {error ? <Notice tone="red">{error}</Notice> : null}
            {hint ? <Text className="text-center text-[13px] font-medium text-muted">{hint}</Text> : null}
            {v.isOrganizer && c.status === "active" ? (
              <Field
                placeholder={t("cleanup.bags")}
                value={bags}
                onChangeText={(s) => setBags(s.replace(/\D/g, ""))}
                keyboardType="number-pad"
                maxLength={4}
              />
            ) : null}
            {action}
          </View>
        </SafeAreaView>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function DisposalOption({
  selected,
  icon,
  title,
  subtitle,
  onPress,
}: {
  selected: boolean;
  icon: ReactNode;
  title: string;
  subtitle?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      className={`flex-row items-center gap-3 rounded-[22px] p-3 ${selected ? "bg-ink" : "bg-card"}`}
    >
      <View className="h-10 w-10 items-center justify-center">{icon}</View>
      <View className="flex-1">
        <Text className={`text-[15px] font-bold ${selected ? "text-white" : "text-ink"}`} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text className={`text-[13px] ${selected ? "text-white/70" : "text-muted"}`} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {selected ? (
        <View className="h-6 w-6 items-center justify-center rounded-full bg-lime">
          <Check color={colors.ink} size={14} strokeWidth={3} />
        </View>
      ) : null}
    </Pressable>
  );
}

function RoundButton({ children, label, onPress }: { children: ReactNode; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      className="mt-2 h-11 w-11 items-center justify-center rounded-full bg-card/90 active:opacity-70"
    >
      {children}
    </Pressable>
  );
}

function Shot({ label, url }: { label: string; url: string }) {
  return (
    <View className="flex-1 gap-1.5">
      <Image source={{ uri: resolveMediaUrl(url) }} style={{ height: 150, borderRadius: 20, backgroundColor: colors.border }} contentFit="cover" />
      <Text className="text-center text-[13px] font-semibold text-muted">{label}</Text>
    </View>
  );
}

function StatTile({ emoji, value, label, tone }: { emoji: EmojiName; value: React.ReactNode; label: string; tone: string }) {
  return (
    <View className={`flex-1 gap-2 rounded-[24px] px-3 py-4 ${tone}`}>
      <Emoji name={emoji} size={30} />
      <View>
        <Text className="font-display text-[26px] leading-[28px] text-ink">{value}</Text>
        <Text className="text-[12px] font-bold text-ink/70">{label}</Text>
      </View>
    </View>
  );
}
