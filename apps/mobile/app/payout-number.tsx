import { useState } from "react";
import { Body, Button, Field, Header, Loading, Notice, Screen, Title } from "~/components/ui";
import { useI18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";

/** The MonCash number Lakay sends the user's payouts to. */
export default function PayoutNumber() {
  const { t, errorText } = useI18n();
  const utils = trpc.useUtils();
  const current = trpc.payments.destination.useQuery();
  const set = trpc.payments.setDestination.useMutation();
  const confirm = trpc.payments.confirmDestination.useMutation();
  const [number, setNumber] = useState(""), [code, setCode] = useState(""), [editing, setEditing] = useState(false);
  const d = current.data;
  const refresh = () => utils.payments.destination.invalidate();
  if (current.isPending) return <Loading />;
  const showForm = editing || !d;
  return <Screen>
    <Header />
    <Title>{t("billing.number")}</Title>
    <Body muted>{t("billing.numberHint")}</Body>
    {current.error ? <Notice tone="red">{errorText(current.error)}</Notice> : null}
    {d && !showForm ? <>
      <Notice tone={d.confirmed ? "green" : "amber"}>{`+${d.msisdn}`} · {d.confirmed ? t("billing.numberConfirmed") : t("billing.numberPending")}</Notice>
      {!d.confirmed ? <>
        <Field label={t("billing.codeField")} value={code} keyboardType="number-pad" maxLength={6} editable={!confirm.isPending} onChangeText={setCode} />
        {confirm.error ? <Notice tone="red">{errorText(confirm.error)}</Notice> : null}
        <Button label={t("billing.confirmCode")} variant="lime" loading={confirm.isPending} disabled={!/^\d{6}$/.test(code)}
          onPress={() => { void confirm.mutateAsync({ code }).then(() => { setCode(""); return refresh(); }).catch(() => {}); }} />
      </> : null}
      <Button label={t("billing.changeNumber")} variant="ghost" onPress={() => { setEditing(true); setNumber(""); set.reset(); }} />
    </> : <>
      <Field label={t("billing.numberField")} value={number} keyboardType="phone-pad" maxLength={20} editable={!set.isPending} onChangeText={setNumber} />
      {set.error ? <Notice tone="red">{errorText(set.error)}</Notice> : null}
      <Button label={t("billing.saveNumber")} variant="lime" loading={set.isPending} disabled={number.replace(/\D/g, "").length < 8}
        onPress={() => { void set.mutateAsync({ msisdn: number }).then(() => { setEditing(false); return refresh(); }).catch(() => {}); }} />
      {d ? <Button label={t("billing.back")} variant="ghost" onPress={() => setEditing(false)} /> : null}
    </>}
  </Screen>;
}
