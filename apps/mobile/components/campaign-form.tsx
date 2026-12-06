import { useState } from "react";
import { View } from "react-native";
import { Body, Button, Chip, Field, Notice, Section, Text } from "./ui";
import { campaignMoney } from "./campaigns";
import { useI18n } from "~/lib/i18n";
import { colors } from "~/lib/theme";

type Item = { category: "expense" | "compensation"; label: string; amountMinor: number; recipient: string };
export type CampaignContent = { title: string; description: string; completionCriteria: string; budget: Item[] };
const blank = () => ({ category: "expense" as Item["category"], label: "", amount: "", recipient: "" });
export function CampaignForm({ initial, busy, onSave, onCancel }: { initial?: CampaignContent; busy: boolean; onSave: (value: CampaignContent) => Promise<void>; onCancel?: () => void }) {
  const { t } = useI18n();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [criteria, setCriteria] = useState(initial?.completionCriteria ?? "");
  const [items, setItems] = useState(initial?.budget.map(i => ({ ...i, amount: (i.amountMinor / 100).toFixed(2) })) ?? [blank()]);
  function minor(value: string) { return /^\d{1,7}([.,]\d{1,2})?$/.test(value.trim()) ? Math.round(Number(value.trim().replace(",", ".")) * 100) : NaN; }
  const budget = items.map(i => ({ category: i.category, label: i.label.trim(), recipient: i.recipient.trim(), amountMinor: minor(i.amount) }));
  const expense = budget.filter(i => i.category === "expense").reduce((s, i) => s + (Number.isFinite(i.amountMinor) ? i.amountMinor : 0), 0);
  const compensation = budget.filter(i => i.category === "compensation").reduce((s, i) => s + (Number.isFinite(i.amountMinor) ? i.amountMinor : 0), 0);
  const valid = title.trim().length >= 3 && description.trim().length >= 10 && criteria.trim().length >= 10 && budget.every(i => i.label.length >= 3 && i.recipient.length >= 3 && Number.isInteger(i.amountMinor) && i.amountMinor > 0) && expense + compensation <= 100_000_000;
  function edit(index: number, changes: Partial<ReturnType<typeof blank>>) { setItems(items.map((i, n) => n === index ? { ...i, ...changes } : i)); }
  return <View className="gap-5">
    <Field label={t("campaigns.name")} value={title} onChangeText={setTitle} maxLength={80} editable={!busy} />
    <Field label={t("campaigns.description")} value={description} onChangeText={setDescription} multiline maxLength={1500} editable={!busy} />
    <Field label={t("campaigns.criteria")} value={criteria} onChangeText={setCriteria} multiline maxLength={1000} editable={!busy} />
    <Body muted>{t("campaigns.criteriaHint")}</Body>
    <Section title={t("campaigns.budget")}>
      <Body muted>{t("campaigns.budgetHint")}</Body>
      {items.map((item, index) => <View key={index} className="gap-3 rounded-[24px] bg-card p-4">
        <Text className="text-[14px] font-bold text-ink">{t("campaigns.line", { n: index + 1 })}</Text>
        <View className="flex-row flex-wrap gap-2">{(["expense", "compensation"] as const).map(category => <Chip key={category} label={t(`campaigns.${category}`)} selected={item.category === category} onPress={() => { if (!busy) edit(index, { category }); }} />)}</View>
        <Field style={{ backgroundColor: colors.background }} label={t("campaigns.item")} value={item.label} maxLength={100} editable={!busy} onChangeText={label => edit(index, { label })} />
        <Field style={{ backgroundColor: colors.background }} label={t("campaigns.amount")} value={item.amount} keyboardType="decimal-pad" maxLength={10} editable={!busy} onChangeText={amount => edit(index, { amount })} />
        <Field style={{ backgroundColor: colors.background }} label={t("campaigns.recipient")} value={item.recipient} maxLength={120} editable={!busy} onChangeText={recipient => edit(index, { recipient })} />
        {items.length > 1 ? <Button small variant="ghost" disabled={busy} label={t("campaigns.removeItem")} onPress={() => setItems(items.filter((_, n) => n !== index))} /> : null}
      </View>)}
      {items.length < 20 ? <Button small variant="secondary" disabled={busy} label={t("campaigns.addItem")} onPress={() => setItems([...items, blank()])} /> : null}
    </Section>
    <View className="rounded-[24px] bg-lime p-5 gap-2"><Body>{t("campaigns.expense")}: {campaignMoney(expense)}</Body><Body>{t("campaigns.compensation")}: {campaignMoney(compensation)}</Body><Text className="font-display text-[28px] text-ink">{campaignMoney(expense + compensation)}</Text></View>
    {!valid ? <Body muted>{t("campaigns.validation")}</Body> : null}
    <Notice tone="amber">{t("campaigns.saveHint")}</Notice>
    <Button label={t("campaigns.save")} loading={busy} disabled={!valid || busy} onPress={() => { void onSave({ title: title.trim(), description: description.trim(), completionCriteria: criteria.trim(), budget }); }} />
    {onCancel ? <Button variant="ghost" disabled={busy} label={t("common.cancel")} onPress={onCancel} /> : null}
  </View>;
}
