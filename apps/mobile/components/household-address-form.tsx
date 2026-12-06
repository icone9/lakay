import { communeAt, communeBySlug, searchCommunes } from "@lakay/db/places";
import { useRef, useState } from "react";
import { View } from "react-native";
import { LakayMap, type LakayMapHandle } from "./map/lakay-map";
import { Body, Button, Chip, Field, Notice, Section } from "./ui";
import { useI18n } from "~/lib/i18n";
import { currentPosition } from "~/lib/location";
import { colors } from "~/lib/theme";
export type AddressDraft = { label: string; contactName: string; contactPhone: string; communityId: string; street: string; landmark: string; instructions: string; lat: number; lng: number };
export function HouseholdAddressForm({ initial, busy, onSave, onCancel }: { initial?: AddressDraft; busy: boolean; onSave: (v: AddressDraft) => Promise<void>; onCancel: () => void }) {
  const { t, errorText } = useI18n(); const map = useRef<LakayMapHandle>(null);
  const [draft, setDraft] = useState(initial ?? { label: '', contactName: '', contactPhone: '+509', communityId: '', street: '', landmark: '', instructions: '', lat: NaN, lng: NaN });
  const [latitude, setLatitude] = useState(initial ? String(initial.lat) : ''); const [longitude, setLongitude] = useState(initial ? String(initial.lng) : '');
  const [search, setSearch] = useState(''); const [locating, setLocating] = useState(false); const [error, setError] = useState<string | null>(null);
  const lat = latitude.trim() ? Number(latitude.replace(',', '.')) : NaN, lng = longitude.trim() ? Number(longitude.replace(',', '.')) : NaN;
  const hasPoint = Number.isFinite(lat) && Number.isFinite(lng) && lat >= 17.9 && lat <= 20.2 && lng >= -74.6 && lng <= -71.5;
  const center = hasPoint ? { lat, lng } : communeBySlug(draft.communityId) ?? { lat: 18.55, lng: -72.3 };
  const valid = draft.label.trim().length >= 2 && draft.contactName.trim().length >= 2 && /^\+509\d{8}$/.test(draft.contactPhone) && draft.street.trim().length >= 5 && Boolean(communeBySlug(draft.communityId)) && hasPoint;
  function pick(point: { lat: number; lng: number }) {
    if (busy || locating) return;
    setLatitude(point.lat.toFixed(6)); setLongitude(point.lng.toFixed(6)); setDraft(d => ({ ...d, communityId: communeAt(point).slug }));
  }
  async function locate() {
    setError(null); setLocating(true);
    try { const p = await currentPosition(); setLatitude(p.lat.toFixed(6)); setLongitude(p.lng.toFixed(6)); setDraft(d => ({ ...d, communityId: communeAt(p).slug })); map.current?.flyTo(p, 17); }
    catch (e) { setError(errorText(e)); } finally { setLocating(false); }
  }
  return <View className="gap-5"><Notice>{t("households.private")}</Notice>
    {([['label','label',60],['contactName','contactName',80],['contactPhone','phone',12],['street','street',300],['landmark','landmark',200],['instructions','instructions',500]] as const).map(([key,label,max]) => <Field key={key} label={t(`households.${label}`)} value={draft[key]} onChangeText={v => setDraft({ ...draft, [key]: v })} maxLength={max} editable={!busy && !locating} multiline={key === 'instructions'} keyboardType={key === 'contactPhone' ? 'phone-pad' : 'default'} />)}
    <Section title={t("households.pin")}><Body muted>{t("households.pinHint")}</Body>
      <LakayMap ref={map} center={center} zoom={14} pins={hasPoint ? [{ id: 'private-address', lat, lng, color: colors.primary, icon: 'dot' }] : []} onPointPress={pick} style={{ height: 240, borderRadius: 24 }} />
      <Button label={t("households.gps")} variant="secondary" loading={locating} disabled={busy} onPress={() => { void locate(); }} />
      {error ? <Notice tone="red">{error}</Notice> : null}
      <Field label={t("households.lat")} value={latitude} onChangeText={setLatitude} editable={!busy && !locating} keyboardType="numbers-and-punctuation" maxLength={12} />
      <Field label={t("households.lng")} value={longitude} onChangeText={setLongitude} editable={!busy && !locating} keyboardType="numbers-and-punctuation" maxLength={13} />
    </Section>
    <Body>{t("households.community")}: {communeBySlug(draft.communityId)?.name ?? '—'}</Body>
    <Field label={t("households.search")} value={search} onChangeText={setSearch} editable={!busy && !locating} />
    {search.trim() ? searchCommunes(search).slice(0,8).map(c => <Chip key={c.slug} label={`${c.name} · ${c.department}`} selected={c.slug === draft.communityId} onPress={() => { if (!busy && !locating) { setDraft({ ...draft, communityId: c.slug }); setSearch(''); map.current?.flyTo(c, 14); } }} />) : null}
    <Body muted>{t("households.pinRequired")}</Body>
    <Button label={t("households.save")} variant="lime" loading={busy} disabled={!valid || locating} onPress={() => { void onSave({ ...draft, lat, lng }); }} />
    <Button label={t("providers.cancel")} variant="ghost" disabled={busy || locating} onPress={onCancel} />
  </View>;
}
