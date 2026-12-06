import { useState } from "react";
import { View } from "react-native";
import { communeBySlug } from "@lakay/db/places";
import { HouseholdGate } from "~/components/household-gate";
import { HouseholdAddressForm, type AddressDraft } from "~/components/household-address-form";
import { Body, Button, Card, Header, Loading, Notice, Screen, Text, Title } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { newClientId } from "~/lib/queue-policy";
import { trpc } from "~/lib/trpc";
export default function Addresses() { return <HouseholdGate returnTo="/households/addresses">{accountId => <List key={accountId} accountId={accountId} />}</HouseholdGate>; }
function List({ accountId }: { accountId: string }) {
  const { t, errorText } = useI18n(); const utils = trpc.useUtils(); const query = trpc.households.addresses.useQuery({ accountId });
  const create = trpc.households.createAddress.useMutation(), update = trpc.households.updateAddress.useMutation(), archive = trpc.households.archiveAddress.useMutation();
  const [edit, setEdit] = useState<{ clientId: string; id?: string; version?: number; initial?: AddressDraft } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  const busy = create.isPending || update.isPending || archive.isPending;
  async function perform(action: () => Promise<unknown>) {
    setError(null); try { await action(); setEdit(null); setConfirm(null); } catch(e) { setError(errorText(e)); } finally { await utils.households.invalidate(); }
  }
  return <Screen footer={error ? <Notice tone="red">{error}</Notice> : undefined}><Header /><Title>{t("households.addresses")}</Title><Body muted>{t("households.addressLock")}</Body>
    {query.error ? <Notice tone="red">{errorText(query.error)}</Notice> : null}{query.isPending ? <Loading /> : null}
    {!query.error && query.data?.length === 0 ? <Body muted>{t("households.addressEmpty")}</Body> : null}
    {!edit ? <Button label={t("households.newAddress")} variant="lime" onPress={() => setEdit({ clientId: newClientId() })} /> : <><Title>{t(edit.id ? "households.editAddress" : "households.newAddress")}</Title><HouseholdAddressForm key={edit.id ? `${edit.id}:${edit.version}` : edit.clientId} initial={edit.initial} busy={busy} onCancel={() => setEdit(null)} onSave={v => perform(() => edit.id && edit.version ? update.mutateAsync({ ...v, id: edit.id, version: edit.version }) : create.mutateAsync({ ...v, clientId: edit.clientId }))} /></>}
    {query.data?.map(a => <Card key={a.id} className="gap-3"><Text className="font-display text-[24px] text-ink">{a.label}</Text><Body>{a.street} · {communeBySlug(a.communityId)?.name}</Body><Body muted>{a.contactName} · {a.contactPhone}</Body>{a.status === 'archived' ? <Body muted>{t("households.archived")}</Body> : <View className="gap-2"><Button small label={t("households.edit")} variant="secondary" disabled={busy} onPress={() => setEdit({ clientId: newClientId(), id: a.id, version: a.version, initial: a })} />{confirm === a.id ? <><Notice tone="amber">{t("households.archiveConfirm")}</Notice><Button small label={t("households.confirm")} disabled={busy} onPress={() => { void perform(() => archive.mutateAsync({ id: a.id, version: a.version })); }} /><Button small label={t("providers.cancel")} variant="ghost" disabled={busy} onPress={() => setConfirm(null)} /></> : <Button small label={t("households.archive")} variant="ghost" disabled={busy} onPress={() => setConfirm(a.id)} />}</View>}</Card>)}
    <Button small label={t("teams.refresh")} variant="ghost" loading={query.isRefetching} onPress={() => { void query.refetch(); }} />
  </Screen>;
}
