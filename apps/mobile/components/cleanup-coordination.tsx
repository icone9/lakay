import { type CleanupStatus, type HelpKind } from "@lakay/db/constants";
import { router } from "expo-router";
import { CalendarDays, MapPin, Truck } from "lucide-react-native";
import { useRef, useState } from "react";
import { ActivityIndicator, useWindowDimensions, View } from "react-native";
import { authClient } from "~/lib/auth";
import { formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { parsePickupTime, pickupFields } from "~/lib/pickup-time";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";
import { Emoji, type EmojiName } from "./emoji";
import { Avatar, Body, Button, Card, Chip, Divider, Field, Notice, Pill, Section, Text } from "./ui";

const HELP_EMOJI: Record<HelpKind, EmojiName> = {
  time: "peopleHugging", bags: "shoppingBags", gloves: "raisingHands", tools: "broom", transport: "deliveryTruck",
};
type Cleanup = { id: string; startsAt: Date | string; status: CleanupStatus; viewer: { isOrganizer: boolean } };
type Offer = { id: string; name: string; kind: HelpKind; note: string | null; mine: boolean; version: number; status: "offered" | "accepted" | "declined" | "withdrawn" };
type Pickup = {
  status: "needed" | "scheduled" | "collected"; version: number;
  collectorName: string | null; pickupAt: Date | string | null; meetingPoint: string | null;
  destination: string | null; note: string | null; collectedAt: Date | string | null;
};
type Run = (action: () => Promise<unknown>, done?: () => void) => Promise<boolean>;

/** Practical coordination, independent of attendance and the evidence/points flow. */
export function CleanupCoordination({ cleanup }: { cleanup: Cleanup }) {
  const { t, errorText } = useI18n();
  const session = authClient.useSession();
  const accountId = session.data?.user.id ?? null;
  const query = trpc.coordination.get.useQuery({ cleanupId: cleanup.id, accountId }, {
    enabled: !session.isPending, refetchOnWindowFocus: "always", refetchInterval: 30_000,
  });
  const saveOffer = trpc.coordination.saveOffer.useMutation();
  const withdraw = trpc.coordination.withdrawOffer.useMutation();
  const review = trpc.coordination.reviewOffer.useMutation();
  const savePickup = trpc.coordination.savePickup.useMutation();
  const collect = trpc.coordination.collectPickup.useMutation();
  const [offerDraft, setOfferDraft] = useState<{ kind: HelpKind; note: string; version: number } | null>(null);
  const [pickupEditing, setPickupEditing] = useState(false);
  const [confirmation, setConfirmation] = useState<{ action: "collect" | "reset"; version: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

  const run: Run = async (action, done) => {
    if (locked.current) return false;
    locked.current = true; setBusy(true); setError(null);
    try {
      await action();
      done?.();
      await query.refetch();
      return true;
    } catch (e) {
      setError(errorText(e));
      void query.refetch();
      return false;
    } finally { locked.current = false; setBusy(false); }
  };

  if (session.isPending || query.isPending) return <ActivityIndicator color={colors.ink} accessibilityLabel={t("common.loading")} />;
  if (!query.data) return <View className="gap-3"><Notice tone="red">{errorText(query.error)}</Notice><Button small variant="secondary" label={t("common.retry")} onPress={() => { void query.refetch(); }} /></View>;
  const data = query.data;
  const pickup = data.pickup;
  const kinds = data.helpKinds;
  const closed = cleanup.status === "cancelled" || cleanup.status === "rejected";
  const showHelp = kinds.length > 0 || data.offers.length > 0;
  if (!data.pickupRelevant && !showHelp) return null;

  function editOffer(kind: HelpKind) {
    const existing = data.offers.find((offer) => offer.mine && offer.kind === kind);
    setError(null);
    setOfferDraft({ kind, note: existing?.note ?? "", version: existing?.version ?? 0 });
  }

  return <View className="gap-6">
    {error && !pickupEditing && !offerDraft ? <Notice tone="red">{error}</Notice> : null}
    {query.error ? <Notice tone="amber">{errorText(query.error)}</Notice> : null}
    {data.pickupRelevant ? <Section title={t("coordination.pickupTitle")}>
      {closed ? <Notice tone="amber">{t("coordination.closed")}</Notice> : null}
      {pickupEditing ? <PickupEditor cleanup={cleanup} pickup={pickup} collectors={[...new Set(data.offers.filter((offer) => offer.kind === "transport" && offer.status === "accepted").map((offer) => offer.name))]} busy={busy} error={error} run={run}
        onCancel={() => { setPickupEditing(false); setError(null); }}
        onSave={(values) => savePickup.mutateAsync({ cleanupId: cleanup.id, status: "scheduled", ...values })} /> : <>
        <View className={`gap-3 rounded-[24px] p-4 ${pickup?.status === "collected" ? "bg-primary-soft" : pickup?.status === "scheduled" ? "bg-cyan-soft" : "bg-surface"}`}>
          <View className="flex-row items-center gap-3">
            <Emoji name={pickup?.status === "collected" ? "checkMarkButton" : "deliveryTruck"} size={34} />
            <Text className="flex-1 text-[17px] leading-6 font-bold text-ink">{t(`coordination.${pickup?.status ?? "needed"}`)}</Text>
          </View>
          {!pickup || pickup.status === "needed" ? <Body>{t("coordination.pickupIntro")}</Body> : <>
            <PlanRow icon="truck" text={pickup.collectorName ?? ""} />
            {pickup.pickupAt ? <PlanRow icon="calendar" text={`${formatWhen(pickup.pickupAt)} · ${t("coordination.timezone")}`} /> : null}
            <PlanRow icon="place" text={`${t("coordination.meetingPoint")}: ${pickup.meetingPoint}`} />
            <PlanRow icon="place" text={`${t("coordination.destination")}: ${pickup.destination}`} />
          </>}
          {pickup?.note ? <Body>{pickup.note}</Body> : null}
          {pickup?.collectedAt ? <Text className="text-[13px] leading-5 text-primary-dark">{t("coordination.collectedAt", { when: formatWhen(pickup.collectedAt) })}</Text> : null}
        </View>
        {data.canManagePickup ? <Button small variant="secondary" disabled={busy} label={t(pickup?.status === "scheduled" ? "coordination.editPlan" : "coordination.plan")} onPress={() => { setPickupEditing(true); setError(null); setConfirmation(null); }} /> : null}
        {confirmation ? <View className="gap-3">
          <Notice tone="amber">{t(confirmation.action === "collect" ? "coordination.collectConfirm" : "coordination.resetConfirm")}</Notice>
          <Button small loading={busy} label={t(confirmation.action === "collect" ? "coordination.confirmCollection" : "coordination.confirm")}
            variant={confirmation.action === "collect" ? "lime" : "danger"}
            onPress={() => { void run(() => confirmation.action === "collect"
              ? collect.mutateAsync({ cleanupId: cleanup.id, version: confirmation.version })
              : savePickup.mutateAsync({ cleanupId: cleanup.id, version: confirmation.version, status: "needed" }), () => setConfirmation(null)); }} />
          <Button small variant="ghost" disabled={busy} label={t("common.cancel")} onPress={() => setConfirmation(null)} />
        </View> : <>
          {data.canCollect ? <Button small variant="lime" disabled={busy} label={t("coordination.collect")} onPress={() => setConfirmation({ action: "collect", version: pickup?.version ?? 0 })} /> : null}
          {data.canManagePickup && pickup?.status === "scheduled" ? <Button small variant="ghost" disabled={busy} label={t("coordination.resetPlan")} onPress={() => setConfirmation({ action: "reset", version: pickup?.version ?? 0 })} /> : null}
        </>}
      </>}
    </Section> : null}

    {showHelp ? <Section title={t("coordination.helpTitle")}>
      {kinds.length ? <Body muted>{t(kinds.length === 1 && kinds[0] === "transport" ? "coordination.transportIntro" : "coordination.helpIntro")}</Body> : null}
      {data.offers.length > 0 ? <Card className="px-4 py-1">
        {data.offers.map((offer, i) => <View key={offer.id}>
          {i ? <Divider /> : null}
          <OfferRow offer={offer} organizer={cleanup.viewer.isOrganizer} busy={busy}
            editable={kinds.includes(offer.kind)} onEdit={() => editOffer(offer.kind)}
            onWithdraw={() => { void run(() => withdraw.mutateAsync({ offerId: offer.id, version: offer.version })); }}
            onReview={(decision) => { void run(() => review.mutateAsync({ offerId: offer.id, version: offer.version, decision })); }} />
        </View>)}
      </Card> : <Body muted>{t("coordination.helpEmpty")}</Body>}
      {offerDraft ? <View className="gap-4 rounded-[24px] bg-surface p-4">
        <Text className="text-[15px] font-bold text-ink">{t("coordination.kind")}</Text>
        <View className="flex-row flex-wrap gap-2">
          {kinds.map((kind) => <Chip key={kind} label={t(`coordination.kinds.${kind}`)} selected={offerDraft.kind === kind} onPress={() => { if (!busy) editOffer(kind); }} />)}
        </View>
        <Field label={t("coordination.details")} accessibilityLabel={t("coordination.details")} placeholder={t("coordination.detailsHint")}
          value={offerDraft.note} onChangeText={(note) => setOfferDraft({ ...offerDraft, note })} editable={!busy} multiline maxLength={280}
          style={{ minHeight: 96, padding: 12, textAlignVertical: "top" }} />
        <Text className="text-[13px] leading-5 text-muted">{t("coordination.privacy")}</Text>
        {error ? <Notice tone="red">{error}</Notice> : null}
        <Button small label={t("coordination.saveOffer")} loading={busy} disabled={offerDraft.note.trim().length < 3 || !kinds.includes(offerDraft.kind)}
          onPress={() => { void run(() => saveOffer.mutateAsync({ cleanupId: cleanup.id, ...offerDraft }), () => setOfferDraft(null)); }} />
        <Button small variant="ghost" disabled={busy} label={t("common.cancel")} onPress={() => { setOfferDraft(null); setError(null); }} />
      </View> : kinds.length ? <Button small variant="secondary" disabled={busy} label={t(accountId ? "coordination.offer" : "coordination.signIn")}
        onPress={() => accountId ? editOffer(kinds[0]!) : router.push({ pathname: "/sign-in", params: { returnTo: `/cleanup/${cleanup.id}` } })} /> : null}
      {offerDraft ? <Text className="text-[13px] leading-5 text-muted">{t("coordination.separateAttendance")}</Text> : null}
    </Section> : null}
  </View>;
}

function PlanRow({ icon, text }: { icon: "truck" | "calendar" | "place"; text: string }) {
  const Icon = icon === "truck" ? Truck : icon === "calendar" ? CalendarDays : MapPin;
  return <View className="flex-row items-start gap-2"><Icon color={colors.ink} size={17} style={{ marginTop: 2 }} /><Text className="flex-1 text-[14px] leading-5 text-ink">{text}</Text></View>;
}

function OfferRow({ offer, organizer, editable, busy, onEdit, onWithdraw, onReview }: {
  offer: Offer; organizer: boolean; editable: boolean; busy: boolean;
  onEdit: () => void; onWithdraw: () => void; onReview: (decision: "accepted" | "declined") => void;
}) {
  const { t } = useI18n();
  return <View className="gap-3 py-4">
    <View className="flex-row items-center gap-3">
      <Avatar name={offer.name} size={36} />
      <View className="flex-1 gap-1"><Text className="text-[15px] font-bold text-ink">{offer.mine ? `${offer.name} · ${t("coordination.you")}` : offer.name}</Text>
        <View className="flex-row items-center gap-1.5"><Emoji name={HELP_EMOJI[offer.kind]} size={20} /><Text className="flex-1 text-[14px] text-muted">{t(`coordination.kinds.${offer.kind}`)}</Text></View>
      </View>
    </View>
    <Pill label={t(`coordination.statuses.${offer.status}`)} tone={offer.status === "accepted" ? "green" : "muted"} />
    {offer.note ? <Text className="text-[14px] leading-5 text-ink">{offer.note}</Text> : null}
    {offer.mine && editable ? <View className="gap-2">
      <Button small variant="secondary" disabled={busy} label={t("coordination.editOffer")} onPress={onEdit} />
      {offer.status === "offered" || offer.status === "accepted" ? <Button small variant="ghost" disabled={busy} label={t("coordination.withdraw")} onPress={onWithdraw} /> : null}
    </View> : null}
    {organizer && !offer.mine && editable && offer.status === "offered" ? <View className="flex-row gap-2">
      <View className="flex-1"><Button small variant="lime" disabled={busy} label={t("coordination.accept")} onPress={() => onReview("accepted")} /></View>
      <View className="flex-1"><Button small variant="secondary" disabled={busy} label={t("coordination.decline")} onPress={() => onReview("declined")} /></View>
    </View> : organizer && !offer.mine && editable && offer.status === "accepted" ? <Button small variant="ghost" disabled={busy} label={t("coordination.release")} onPress={() => onReview("declined")} /> : null}
  </View>;
}

function PickupEditor({ cleanup, pickup, collectors, busy, error, run, onCancel, onSave }: {
  cleanup: Cleanup; pickup: Pickup | null; collectors: string[]; busy: boolean; error: string | null; run: Run; onCancel: () => void;
  onSave: (values: { version: number; collectorName: string; pickupAt: number; meetingPoint: string; destination: string; note: string }) => Promise<unknown>;
}) {
  const { t } = useI18n();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 360 || fontScale > 1.2;
  // Capture the version when opening; background refreshes must not overwrite a newer plan.
  const [version] = useState(pickup?.version ?? 0);
  const [collectorName, setCollectorName] = useState(pickup?.collectorName ?? "");
  const [when, setWhen] = useState(() => pickupFields(pickup?.pickupAt ?? Math.max(new Date(cleanup.startsAt).getTime() + 7_200_000, Date.now() + 3_600_000)));
  const [meetingPoint, setMeetingPoint] = useState(pickup?.meetingPoint ?? "");
  const [destination, setDestination] = useState(pickup?.destination ?? "");
  const [note, setNote] = useState(pickup?.note ?? "");
  const pickupAt = parsePickupTime(when.date, when.time);
  const beforeCleanup = pickupAt !== null && pickupAt < new Date(cleanup.startsAt).getTime();
  const valid = collectorName.trim() && meetingPoint.trim() && destination.trim() && pickupAt !== null && !beforeCleanup;
  return <View className="gap-4 rounded-[24px] bg-surface p-4">
    <Text className="text-[13px] leading-5 text-muted">{t("coordination.publicPlan")}</Text>
    {collectors.length ? <View className="gap-2">
      <Text className="text-[13px] leading-5 text-muted">{t("coordination.acceptedTransport")}</Text>
      <View className="flex-row flex-wrap gap-2">{collectors.map((name) => <Chip key={name} label={name} selected={collectorName === name} onPress={() => { if (!busy) setCollectorName(name); }} />)}</View>
    </View> : null}
    <Field label={t("coordination.collector")} accessibilityLabel={t("coordination.collector")} placeholder={t("coordination.collectorHint")} value={collectorName} onChangeText={setCollectorName} maxLength={80} editable={!busy} />
    <View className={compact ? "gap-3" : "flex-row items-start gap-3"}>
      <View className={compact ? undefined : "flex-1"}><Field label={t("coordination.date")} accessibilityLabel={t("coordination.date")} value={when.date} onChangeText={(date) => setWhen({ ...when, date })} maxLength={10} keyboardType="numbers-and-punctuation" editable={!busy} /></View>
      <View className={compact ? undefined : "flex-1"}><Field label={t("coordination.time")} accessibilityLabel={t("coordination.time")} value={when.time} onChangeText={(time) => setWhen({ ...when, time })} maxLength={5} keyboardType="numbers-and-punctuation" editable={!busy} /></View>
    </View>
    <Text className="text-[13px] leading-5 text-muted">{t("coordination.timezone")}</Text>
    {beforeCleanup ? <Notice tone="red">{t("errors.pickup_before_cleanup")}</Notice> : null}
    {pickupAt === null ? <Notice tone="red">{t("errors.pickup_invalid_time")}</Notice> : null}
    <Field label={t("coordination.meetingPoint")} accessibilityLabel={t("coordination.meetingPoint")} placeholder={t("coordination.meetingHint")} value={meetingPoint} onChangeText={setMeetingPoint} maxLength={160} editable={!busy} />
    <Field label={t("coordination.destination")} accessibilityLabel={t("coordination.destination")} placeholder={t("coordination.destinationHint")} value={destination} onChangeText={setDestination} maxLength={160} editable={!busy} />
    <Field label={t("coordination.pickupNote")} accessibilityLabel={t("coordination.pickupNote")} value={note} onChangeText={setNote} maxLength={280} multiline editable={!busy} style={{ minHeight: 80, padding: 12, textAlignVertical: "top" }} />
    {error ? <Notice tone="red">{error}</Notice> : null}
    <Button small label={t("coordination.savePlan")} loading={busy} disabled={!valid} onPress={() => { if (pickupAt !== null) void run(() => onSave({ version, collectorName, pickupAt, meetingPoint, destination, note }), onCancel); }} />
    <Button small variant="ghost" disabled={busy} label={t("common.cancel")} onPress={onCancel} />
  </View>;
}
