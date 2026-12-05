import type { SiteCheckResult } from "@lakay/db/constants";
import { communeAt } from "@lakay/db/places";
import { distanceM, POINTS } from "@lakay/db/rules";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { Navigation } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Alert, Linking, Platform, RefreshControl, View } from "react-native";
import { Emoji } from "~/components/emoji";
import { SITE_KIND_BG, SiteBadge, SiteStatus } from "~/components/sites";
import { Text } from "~/components/text";
import {
  Avatar,
  AvatarStack,
  Button,
  Card,
  Divider,
  Field,
  Header,
  Loading,
  Notice,
  Pill,
  Row,
  Screen,
  Section,
  StatTile,
} from "~/components/ui";
import { resolveMediaUrl } from "~/lib/config";
import { formatDistance, formatWhen } from "~/lib/format";
import { useI18n } from "~/lib/i18n";
import { type Coords, currentPosition, currentPositionIfAllowed } from "~/lib/location";
import { takePhoto, uploadPhoto } from "~/lib/photos";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

const RESULT_TONE = { setup: "lime", ok: "green", full: "amber", closed: "muted" } as const;

export default function SiteDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, errorText } = useI18n();
  const utils = trpc.useUtils();
  const site = trpc.sites.get.useQuery({ id });
  const [here, setHere] = useState<Coords | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [thanks, setThanks] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", schedule: "", note: "" });

  useEffect(() => {
    currentPositionIfAllowed().then(setHere).catch(() => undefined);
  }, []);

  const refresh = () => {
    void utils.sites.invalidate();
    void utils.me.invalidate();
  };
  const join = trpc.sites.join.useMutation({ onSuccess: refresh });
  const leave = trpc.sites.leave.useMutation({ onSuccess: refresh });
  const check = trpc.sites.check.useMutation({ onSuccess: refresh });
  const update = trpc.sites.update.useMutation({ onSuccess: refresh });
  const remove = trpc.sites.remove.useMutation({ onSuccess: refresh });

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key);
    setError(null);
    setThanks(null);
    try {
      await action();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  /** A visit, from the site itself. "setup" needs a fresh photo. */
  const visit = (result: SiteCheckResult) =>
    run(result, async () => {
      let photoId: string | undefined;
      if (result === "setup") {
        const uri = await takePhoto();
        if (!uri) return;
        const pos = await currentPosition();
        photoId = (await uploadPhoto(uri, pos)).id;
      }
      const pos = await currentPosition();
      setHere(pos);
      const res = await check.mutateAsync({ id, result, photoId, ...pos });
      setThanks(res.paid ? t("sites.thanks", { n: POINTS.siteChecked }) : t("sites.thanksNoPoints"));
    });

  if (site.isPending) return <Loading />;
  if (site.error) {
    return (
      <Screen>
        <Header />
        <Notice tone="red">{errorText(site.error)}</Notice>
      </Screen>
    );
  }

  const s = site.data;
  const v = s.viewer;
  const canEdit = v.isCaretaker || v.isAdmin;
  const canRemove = v.isAdmin || (v.isCreator && !s.verifiedAt);
  const place = communeAt(s).name;
  const away = here ? formatDistance(distanceM(here, s)) : null;

  const openDirections = () => {
    const url =
      Platform.OS === "ios"
        ? `maps://?daddr=${s.lat},${s.lng}`
        : `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`;
    void Linking.openURL(url);
  };

  return (
    <Screen refreshControl={<RefreshControl refreshing={site.isRefetching} onRefresh={async () => { await site.refetch(); }} tintColor={colors.ink} />}>
      <Header />

      {/* Hero */}
      <View>
        <Image source={{ uri: resolveMediaUrl(s.photoUrl) }} style={{ height: 220, borderRadius: 28, backgroundColor: colors.surface }} contentFit="cover" />
        <View className="absolute left-3 top-3">
          <SiteBadge kind={s.kind} size={56} />
        </View>
      </View>

      <View className="gap-2">
        <View className="flex-row flex-wrap items-center gap-2">
          <SiteStatus site={s} />
          {s.stage === "active" ? <Pill label={s.verifiedAt ? t("sites.verified") : t("sites.unverified")} tone={s.verifiedAt ? "lime" : "muted"} /> : null}
        </View>
        <Text className="font-display text-[30px] leading-[34px] text-ink">{s.name}</Text>
        <Text className="text-[15px] font-semibold text-muted">
          {[t(`sites.kinds.${s.kind}`), place, away].filter(Boolean).join(" · ")}
        </Text>
      </View>

      <Button label={t("sites.directions")} variant="secondary" icon={<Navigation color={colors.ink} size={18} />} onPress={openDirections} />

      {/* Numbers */}
      <View className="flex-row gap-2.5">
        <StatTile value={s.caretakers.length} label={t("sites.caretakersLabel")} bg={SITE_KIND_BG[s.kind]} />
        <StatTile value={s.cleanupsServed} label={t("sites.servedCleanups")} bg={colors.card} />
      </View>

      {/* Details */}
      <Card className="px-4 py-1">
        {s.schedule ? (
          // Hours are the most useful line here: let them wrap instead of truncating.
          <View className="flex-row items-center gap-3 py-3">
            <Emoji name="calendar" size={28} />
            <Text className="flex-1 text-[16px] font-bold leading-[22px] text-ink">{s.schedule}</Text>
          </View>
        ) : null}
        {s.schedule ? <Divider /> : null}
        <Row
          icon={<Emoji name="hourglassNotDone" size={28} />}
          title={s.lastCheckedAt ? t("sites.lastCheck", { when: formatWhen(s.lastCheckedAt) }) : t("sites.neverChecked")}
        />
        <Divider />
        <Row
          icon={<Avatar name={s.creatorName} seed={s.createdBy} size={28} />}
          title={t(s.stage === "proposed" ? "sites.proposedBy" : "sites.addedBy", { name: s.creatorName || "—" })}
          subtitle={formatWhen(s.createdAt)}
        />
        {s.note ? (
          <>
            <Divider />
            <Text className="py-3 text-[15px] leading-[22px] text-ink">{s.note}</Text>
          </>
        ) : null}
      </Card>

      {/* What to do here */}
      {v.signedIn ? (
        <View className="gap-3 rounded-[28px] bg-ink p-5">
          {s.stage === "proposed" ? (
            <>
              <Text className="font-display text-[22px] text-lime">{t("sites.setupTitle")}</Text>
              <Text className="text-[14px] leading-5 text-white/80">{t("sites.setupHint")}</Text>
              <Button label={t("sites.setup")} variant="lime" loading={busy === "setup"} onPress={() => visit("setup")} />
            </>
          ) : v.checkedToday && !thanks ? (
            <Text className="text-[15px] font-semibold text-white">{t("sites.checkedToday")}</Text>
          ) : (
            <>
              <Text className="font-display text-[22px] text-lime">{t("sites.checkTitle")}</Text>
              <Text className="text-[14px] leading-5 text-white/80">{t("sites.checkHint", { n: POINTS.siteChecked })}</Text>
              <Button variant="lime" label={t("sites.checkOk")} loading={busy === "ok"} onPress={() => visit("ok")} />
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <Button small variant="secondary" label={t("sites.checkFull")} loading={busy === "full"} onPress={() => visit("full")} />
                </View>
                <View className="flex-1">
                  <Button small variant="secondary" label={t("sites.checkClosed")} loading={busy === "closed"} onPress={() => visit("closed")} />
                </View>
              </View>
            </>
          )}
          {thanks ? <Notice tone="lime">{thanks}</Notice> : null}
          {error ? <Notice tone="red">{error}</Notice> : null}
        </View>
      ) : (
        <Button label={t("cleanup.signInToJoin")} onPress={() => router.push("/sign-in")} />
      )}

      {/* Caretakers */}
      <Section title={t("sites.caretakersTitle", { n: s.caretakers.length })}>
        <Card className="gap-4 p-4">
          {s.caretakers.length > 0 ? (
            <AvatarStack people={s.caretakers.map((c) => ({ id: c.userId, name: c.name }))} max={7} />
          ) : (
            <Text className="text-muted">{t("sites.noCaretakers")}</Text>
          )}
          {v.isCaretaker ? <Text className="text-[14px] leading-5 text-muted">{t("sites.joinedNote")}</Text> : null}
          {v.signedIn ? (
            v.isCaretaker ? (
              <Button small variant="ghost" label={t("sites.leave")} loading={busy === "leave"} onPress={() => run("leave", async () => void (await leave.mutateAsync({ id })))} />
            ) : (
              <Button label={t("sites.join")} loading={busy === "join"} onPress={() => run("join", async () => void (await join.mutateAsync({ id })))} />
            )
          ) : null}
        </Card>
      </Section>

      {/* Visits */}
      {s.checks.length > 0 ? (
        <Section title={t("sites.history")}>
          <Card className="px-4 py-1">
            {s.checks.map((c, i) => (
              <View key={c.id}>
                {i > 0 ? <Divider /> : null}
                <Row
                  icon={
                    c.photoUrl ? (
                      <Image source={{ uri: resolveMediaUrl(c.photoUrl) }} style={{ width: 40, height: 40, borderRadius: 12 }} contentFit="cover" />
                    ) : (
                      <Avatar name={c.userName} seed={c.userId} size={40} />
                    )
                  }
                  title={c.userName || "—"}
                  subtitle={formatWhen(c.createdAt)}
                  trailing={<Pill label={t(`sites.results.${c.result}`)} tone={RESULT_TONE[c.result]} />}
                />
              </View>
            ))}
          </Card>
        </Section>
      ) : null}

      {/* Manage */}
      {canEdit ? (
        editing ? (
          <Card className="gap-3 p-4">
            <Field label={t("sites.name")} value={form.name} onChangeText={(name) => setForm((f) => ({ ...f, name }))} maxLength={60} />
            <Field label={t("sites.schedule")} placeholder={t("sites.schedulePlaceholder")} value={form.schedule} onChangeText={(schedule) => setForm((f) => ({ ...f, schedule }))} maxLength={120} />
            <Field label={t("sites.note")} value={form.note} onChangeText={(note) => setForm((f) => ({ ...f, note }))} maxLength={280} />
            <Button
              label={t("sites.save")}
              loading={busy === "save"}
              disabled={form.name.trim().length < 3}
              onPress={() =>
                run("save", async () => {
                  await update.mutateAsync({ id, name: form.name.trim(), schedule: form.schedule.trim(), note: form.note.trim() });
                  setEditing(false);
                })
              }
            />
            <Button variant="ghost" label={t("common.cancel")} onPress={() => setEditing(false)} />
          </Card>
        ) : (
          <Button
            variant="secondary"
            label={t("sites.edit")}
            onPress={() => {
              setForm({ name: s.name, schedule: s.schedule ?? "", note: s.note ?? "" });
              setEditing(true);
            }}
          />
        )
      ) : null}
      {canRemove ? (
        <Button
          variant="ghost"
          label={t("sites.remove")}
          onPress={() =>
            Alert.alert(t("sites.remove"), t("sites.removeConfirm"), [
              { text: t("common.cancel"), style: "cancel" },
              {
                text: t("sites.remove"),
                style: "destructive",
                onPress: () =>
                  run("remove", async () => {
                    await remove.mutateAsync({ id });
                    router.back();
                  }),
              },
            ])
          }
        />
      ) : null}
    </Screen>
  );
}
