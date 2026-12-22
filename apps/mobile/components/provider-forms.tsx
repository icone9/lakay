import { busiestDepartment } from "@lakay/db/haiti-map";
import { communeBySlug, searchCommunes } from "@lakay/db/places";
import { useState } from "react";
import { View } from "react-native";
import { HaitiMap } from "./haiti-map";
import { Body, Button, Chip, Field, Notice, Section } from "./ui";
import { colors } from "~/lib/theme";
import { useI18n } from "~/lib/i18n";
import { providerStrings } from "~/lib/provider-strings";
import { parseClaimAmount } from "./claim-form";

export type ProviderDraft = { name: string; description: string; contactPhone: string; disposalPolicy: string; serviceAreas: { communityId: string; details: string }[] };
export type PlanDraft = { name: string; description: string; priceMinor: number; weekdays: number[]; windowStart: string; windowEnd: string; bagsPerPickup: number; acceptedWaste: string; excludedWaste: string; terms: string };

export function ProviderForm({ initial, busy, onSave, onCancel }: { initial?: ProviderDraft; busy: boolean; onSave: (v: ProviderDraft) => Promise<void>; onCancel?: () => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<ProviderDraft>(initial ?? { name: "", description: "", contactPhone: "+509", disposalPolicy: "", serviceAreas: [] });
  const [search, setSearch] = useState("");
  const valid = draft.name.trim().length >= 3 && draft.description.trim().length >= 10 && draft.disposalPolicy.trim().length >= 10 && /^\+509\d{8}$/.test(draft.contactPhone) && draft.serviceAreas.length > 0 && draft.serviceAreas.every(a => a.details.trim().length >= 3);
  return <View className="gap-5">
    {([['name', 'name', 80], ['description', 'description', 1000], ['contactPhone', 'phone', 12], ['disposalPolicy', 'disposal', 1000]] as const).map(([key, label, max]) => <Field key={key} label={t(`providers.${label}`)} value={draft[key]} onChangeText={value => setDraft({ ...draft, [key]: value })} maxLength={max} editable={!busy} multiline={key === 'description' || key === 'disposalPolicy'} keyboardType={key === 'contactPhone' ? 'phone-pad' : 'default'} style={key === 'description' || key === 'disposalPolicy' ? { minHeight: 110, textAlignVertical: 'top' } : undefined} />)}
    <Body muted>{t("providers.privatePhone")}</Body>
    <Section title={t("providers.areas")}><Body muted>{t("providers.areaHint")}</Body>
      {draft.serviceAreas.map((a, index) => <View key={a.communityId} className="gap-2"><Body>{communeBySlug(a.communityId)?.name ?? a.communityId}</Body>
        <Field label={t("providers.areaDetails")} value={a.details} maxLength={200} editable={!busy} onChangeText={details => setDraft({ ...draft, serviceAreas: draft.serviceAreas.map((x, i) => i === index ? { ...x, details } : x) })} />
        <Button small variant="ghost" label={`${t("providers.remove")} · ${communeBySlug(a.communityId)?.name ?? a.communityId}`} disabled={busy} onPress={() => setDraft({ ...draft, serviceAreas: draft.serviceAreas.filter((_, i) => i !== index) })} />
      </View>)}
      <HaitiMap
        colorOf={(slug) => (draft.serviceAreas.some(a => a.communityId === slug) ? colors.lime : undefined)}
        startIn={busiestDepartment(draft.serviceAreas.map(a => a.communityId))}
        onSelect={(slug) => {
          if (busy) return;
          const served = draft.serviceAreas.some(a => a.communityId === slug);
          if (served) setDraft({ ...draft, serviceAreas: draft.serviceAreas.filter(a => a.communityId !== slug) });
          else if (draft.serviceAreas.length < 20) setDraft({ ...draft, serviceAreas: [...draft.serviceAreas, { communityId: slug, details: "" }] });
        }}
      />
      <Body muted>{t("providers.mapToggle")}</Body>
      <Body muted>{t("providers.selected", { n: draft.serviceAreas.length })}</Body>
      {draft.serviceAreas.length < 20 ? <><Field label={t("providers.search")} value={search} onChangeText={setSearch} editable={!busy} />
        {search.trim() ? <View className="gap-2">{searchCommunes(search).filter(c => !draft.serviceAreas.some(a => a.communityId === c.slug)).slice(0, 8).map(c => <Chip key={c.slug} label={`${c.name} · ${c.department}`} onPress={() => { if (!busy) { setDraft({ ...draft, serviceAreas: [...draft.serviceAreas, { communityId: c.slug, details: "" }] }); setSearch(""); } }} />)}</View> : null}</> : null}
    </Section>
    <Notice>{t(initial ? "providers.editWarning" : "providers.profileHint")}</Notice>
    <Button label={t("providers.save")} variant="lime" loading={busy} disabled={!valid} onPress={() => { void onSave(draft); }} />
    {onCancel ? <Button label={t("providers.cancel")} variant="ghost" disabled={busy} onPress={onCancel} /> : null}
  </View>;
}

export function PlanForm({ initial, busy, onSave, onCancel }: { initial?: PlanDraft; busy: boolean; onSave: (v: PlanDraft) => Promise<void>; onCancel: () => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<PlanDraft>(initial ?? { name: "", description: "", priceMinor: 0, weekdays: [], windowStart: "08:00", windowEnd: "12:00", bagsPerPickup: 1, acceptedWaste: "", excludedWaste: "", terms: "" });
  const [price, setPrice] = useState(initial ? (initial.priceMinor / 100).toFixed(2) : "");
  const [bags, setBags] = useState(String(initial?.bagsPerPickup ?? 1));
  const priceMinor = parseClaimAmount(price);
  const valid = draft.name.trim().length >= 3 && draft.description.trim().length >= 10 && Number.isInteger(priceMinor) && priceMinor > 0 && priceMinor <= 100_000_000 && draft.weekdays.length > 0 && [draft.windowStart, draft.windowEnd].every(v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)) && draft.windowStart < draft.windowEnd && /^\d+$/.test(bags) && Number(bags) >= 1 && Number(bags) <= 100 && draft.acceptedWaste.trim().length >= 3 && draft.excludedWaste.trim().length >= 3 && draft.terms.trim().length >= 10;
  return <View className="gap-5">
    <Field label={t("providers.planName")} value={draft.name} maxLength={80} editable={!busy} onChangeText={name => setDraft({ ...draft, name })} />
    <Field label={t("providers.planDescription")} value={draft.description} maxLength={1000} multiline editable={!busy} onChangeText={description => setDraft({ ...draft, description })} />
    <Field label={t("providers.price")} value={price} maxLength={12} keyboardType="decimal-pad" editable={!busy} onChangeText={setPrice} />
    <Body>{t("providers.days")}</Body><View className="flex-row flex-wrap gap-2">{providerStrings.day.map((label, day) => <Chip key={day} label={label} selected={draft.weekdays.includes(day)} onPress={() => { if (!busy) setDraft({ ...draft, weekdays: draft.weekdays.includes(day) ? draft.weekdays.filter(d => d !== day) : [...draft.weekdays, day].sort() }); }} />)}</View>
    <Body muted>{t("providers.timeHint")}</Body>
    <Field label={t("providers.start")} value={draft.windowStart} maxLength={5} editable={!busy} onChangeText={windowStart => setDraft({ ...draft, windowStart })} />
    <Field label={t("providers.end")} value={draft.windowEnd} maxLength={5} editable={!busy} onChangeText={windowEnd => setDraft({ ...draft, windowEnd })} />
    <Field label={t("providers.bags")} value={bags} maxLength={3} keyboardType="number-pad" editable={!busy} onChangeText={setBags} />
    {([['acceptedWaste', 'accepted', 500], ['excludedWaste', 'excluded', 500], ['terms', 'terms', 1500]] as const).map(([key, label, max]) => <Field key={key} label={t(`providers.${label}`)} value={draft[key]} maxLength={max} multiline editable={!busy} onChangeText={v => setDraft({ ...draft, [key]: v })} style={{ minHeight: 100, textAlignVertical: 'top' }} />)}
    <Notice>{t(initial ? "providers.editPlanHint" : "providers.planHint")}</Notice>
    <Button label={t("providers.save")} variant="lime" loading={busy} disabled={!valid} onPress={() => { void onSave({ ...draft, priceMinor, bagsPerPickup: Number(bags) }); }} />
    <Button label={t("providers.cancel")} variant="ghost" disabled={busy} onPress={onCancel} />
  </View>;
}
