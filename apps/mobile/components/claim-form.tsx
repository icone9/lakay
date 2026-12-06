import { useState } from "react";
import { View } from "react-native";
import { campaignMoney } from "./campaigns";
import { Body, Button, Chip, Field, Loading, Notice, Section, Text } from "./ui";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";
import { trpc } from "~/lib/trpc";

type Allocation = { userId: string; kind: "individual" | "team"; amountMinor: number };
export type ClaimContent = { description: string; allocations: Allocation[] };
export function parseClaimAmount(value: string) { return /^\d{1,7}([.,]\d{1,2})?$/.test(value.trim()) ? Math.round(Number(value.trim().replace(",", ".")) * 100) : NaN; }
export function ClaimForm({ campaignId, accountId, ceiling, initial, initialNames = {}, busy, onSave, onCancel }: { campaignId: string; accountId: string; ceiling: number; initial?: ClaimContent; initialNames?: Record<string, string>; busy: boolean; onSave: (v: ClaimContent) => Promise<void>; onCancel?: () => void }) {
  const { t, errorText } = useI18n(); const [description, setDescription] = useState(initial?.description ?? ""); const [search, setSearch] = useState("");
  const [rows, setRows] = useState(initial?.allocations.map(a => ({ ...a, name: initialNames[a.userId] ?? a.userId, amount: (a.amountMinor / 100).toFixed(2) })) ?? []);
  const candidates = trpc.claims.candidates.useQuery({ campaignId, accountId, search });
  const allocations = rows.map(r => ({ userId: r.userId, kind: r.kind, amountMinor: parseClaimAmount(r.amount) }));
  const total = allocations.reduce((n, a) => n + (Number.isFinite(a.amountMinor) ? a.amountMinor : 0), 0);
  const valid = description.trim().length >= 10 && rows.length > 0 && allocations.every(a => Number.isInteger(a.amountMinor) && a.amountMinor > 0) && total <= ceiling;
  function edit(userId: string, values: Partial<(typeof rows)[number]>) { setRows(rows.map(r => r.userId === userId ? { ...r, ...values } : r)); }
  return <View className="gap-5"><Field label={t("claims.description")} value={description} multiline maxLength={1500} editable={!busy} onChangeText={setDescription} />
    <Section title={t("claims.recipients")}><Body muted>{t("claims.recipientHint")}</Body>
      {rows.map(r => <View key={r.userId} className="gap-3 rounded-[24px] bg-card p-4"><Text className="text-[18px] font-bold text-ink">{r.name}</Text>
        <View className="flex-row flex-wrap gap-2">{(["individual", "team"] as const).map(kind => <Chip key={kind} label={t(`claims.kind.${kind}`)} selected={r.kind === kind} onPress={() => { if (!busy) edit(r.userId, { kind }); }} />)}</View>
        <Field style={{ backgroundColor: colors.background }} label={t("campaigns.amount")} value={r.amount} maxLength={10} keyboardType="decimal-pad" editable={!busy} onChangeText={amount => edit(r.userId, { amount })} />
        <Button small variant="ghost" label={t("claims.removeRecipient")} disabled={busy} onPress={() => setRows(rows.filter(v => v.userId !== r.userId))} />
      </View>)}
      {rows.length < 20 ? <><Field label={t("claims.search")} value={search} maxLength={80} editable={!busy} onChangeText={setSearch} />
        {candidates.isPending ? <Loading /> : null}{candidates.error ? <Notice tone="red">{errorText(candidates.error)}</Notice> : null}
        {candidates.data?.filter(u => !rows.some(r => r.userId === u.id)).map(u => <Button key={u.id} small variant="secondary" disabled={busy} label={t("claims.addRecipient", { name: u.name })} onPress={() => setRows([...rows, { userId: u.id, kind: "individual", name: u.name, amount: "", amountMinor: 0 }])} />)}
      </> : null}
    </Section>
    <View className="rounded-[24px] bg-lime p-5 gap-2"><Text className="font-display text-[30px] text-ink">{campaignMoney(total)}</Text><Body>{t("claims.ceiling", { amount: campaignMoney(ceiling) })}</Body></View>
    {!valid ? <Body muted>{t("claims.validation")}</Body> : null}
    <Button label={t("claims.save")} loading={busy} disabled={!valid || busy} onPress={() => { void onSave({ description: description.trim(), allocations }); }} />
    {onCancel ? <Button variant="ghost" label={t("common.cancel")} disabled={busy} onPress={onCancel} /> : null}
  </View>;
}
