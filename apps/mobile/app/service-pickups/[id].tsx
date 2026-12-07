import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { HouseholdGate } from '~/components/household-gate';
import { PrivateAddress } from '~/components/household-details';
import { BillingHistory,CompanyProofs,companyMoney } from '~/components/company-billing';
import { Body,Button,Field,Header,Loading,Notice,Screen,Title } from '~/components/ui';
import { takePhoto } from '~/lib/photos';
import { currentPosition } from '~/lib/location';
import { uploadPrivateImage } from '~/lib/receipts';
import { useI18n } from '~/lib/i18n';
import { formatWhen } from '~/lib/format';
import { trpc } from '~/lib/trpc';
export default function Pickup(){const {id}=useLocalSearchParams<{id:string}>();return <HouseholdGate returnTo={`/service-pickups/${id}`}>{accountId=><Detail key={`${id}:${accountId}`} id={id} accountId={accountId}/>}</HouseholdGate>;}
function Detail({id,accountId}:{id:string;accountId:string}) {
 const {t,errorText}=useI18n(),utils=trpc.useUtils();const query=trpc.companyBilling.getPickup.useQuery({id,accountId}),complete=trpc.companyBilling.completePickup.useMutation(),decide=trpc.companyBilling.decidePickup.useMutation();const [bags,setBags]=useState('1'),[note,setNote]=useState(''),[error,setError]=useState<string|null>(null),[busy,setBusy]=useState(false),[action,setAction]=useState<'complete'|'confirmed'|'disputed'|'missed'|null>(null);
 async function perform(fn:()=>Promise<unknown>){setBusy(true);setError(null);try{await fn();setAction(null);setNote('');}catch(e){setError(errorText(e));}finally{await utils.companyBilling.invalidate();setBusy(false);}}
 if(query.isPending)return <Loading/>;const j=query.data;if(!j)return <Screen><Header/><Notice tone="red">{errorText(query.error)}</Notice><Button label={t('common.retry')} onPress={()=>{void query.refetch();}}/></Screen>;
 function capture(){void perform(async()=>{const uri=await takePhoto();if(uri)await uploadPrivateImage(`/api/company-documents/pickup/${id}`,j!.version,uri);});}
 function save(){void perform(async()=>{if(action==='complete'){const point=await currentPosition();return complete.mutateAsync({id,version:j!.version,...point,bags:Number(bags),note});}return decide.mutateAsync({id,version:j!.version,action:action as 'confirmed'|'disputed'|'missed',note});});}
 return <Screen footer={error?<Notice tone="red">{error}</Notice>:undefined}><Header/><Body muted>{j.providerName}</Body><Title>{t('billing.pickup')}</Title><Body>{formatWhen(j.startsAt)} – {formatWhen(j.endsAt)}</Body><Body>{t(`billing.status.${j.status}`)}</Body><Body>{t('billing.company')}: {companyMoney(j.companyMinor)}</Body><PrivateAddress address={j.address}/><Notice>{t('billing.earningsHint')}</Notice><CompanyProofs kind="pickup" targetId={id} version={j.version} proofs={j.proofs} accountId={accountId} onUploaded={()=>utils.companyBilling.invalidate()}/>
 {j.isOwner&&j.status==='scheduled'?<><Body muted>{t('billing.completeHint')}</Body><Button label={t('billing.capture')} variant="secondary" disabled={busy||j.proofs.length>=3||Date.now()<new Date(j.startsAt).getTime()-12*3600000||Date.now()>new Date(j.endsAt).getTime()+48*3600000} onPress={capture}/><Field label={t('billing.bags')} value={bags} keyboardType="number-pad" maxLength={3} editable={!busy} onChangeText={setBags}/><Button label={t('billing.complete')} variant="lime" disabled={busy||!j.proofs.length||!/^\d+$/.test(bags)||Number(bags)<1||Number(bags)>j.maxBags} onPress={()=>setAction('complete')}/><Button label={t('billing.missed')} variant="secondary" disabled={busy} onPress={()=>setAction('missed')}/></>:null}
 {j.isCustomer&&j.status==='completed'?<><Notice tone="amber">{t('billing.finalWork')}</Notice><Button label={t('billing.confirmWork')} variant="lime" disabled={busy} onPress={()=>setAction('confirmed')}/><Button label={t('billing.disputeWork')} variant="secondary" disabled={busy} onPress={()=>setAction('disputed')}/></>:null}
 {j.independentAdmin&&['completed','disputed'].includes(j.status)?<><Body>{t('billing.reviewWork')}</Body><Button label={t('billing.confirmWork')} disabled={busy} onPress={()=>setAction('confirmed')}/><Button label={t('billing.missed')} variant="secondary" disabled={busy} onPress={()=>setAction('missed')}/></>:null}
 {action?<><Field label={t('billing.note')} value={note} maxLength={700} multiline editable={!busy} onChangeText={setNote}/><Notice tone="amber">{action==='confirmed'?t('billing.finalWork'):t('billing.workNote')}</Notice><Button label={t('billing.confirm')} loading={busy} disabled={note.trim().length<10} onPress={save}/><Button label={t('billing.back')} variant="ghost" disabled={busy} onPress={()=>setAction(null)}/></>:null}<BillingHistory entries={j.history}/><Button label={t('teams.refresh')} variant="ghost" onPress={()=>{void query.refetch();}}/></Screen>;
}
