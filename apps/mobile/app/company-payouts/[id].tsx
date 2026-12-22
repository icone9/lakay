import {useLocalSearchParams} from 'expo-router';
import {useState} from 'react';
import {HouseholdGate} from '~/components/household-gate';
import {BillingHistory,CompanyProofs,companyMoney} from '~/components/company-billing';
import {MoncashTransfer} from '~/components/moncash-payout';
import {initialPaymentDetails,PaymentFields,paymentTimestamp,validPayment} from '~/components/funds';
import {Body,Button,Card,Field,Header,Loading,Notice,Screen,Title} from '~/components/ui';
import {useI18n} from '~/lib/i18n';
import {trpc} from '~/lib/trpc';
type Action='approved'|'rejected'|'cancelled'|'sent'|'withdraw'|'confirmed'|'disputed'|'note';
export default function CompanyPayout(){const {id}=useLocalSearchParams<{id:string}>();return <HouseholdGate returnTo={`/company-payouts/${id}`}>{accountId=><Detail key={`${id}:${accountId}`} id={id} accountId={accountId}/>}</HouseholdGate>;}
function Detail({id,accountId}:{id:string;accountId:string}){
 const {t,errorText}=useI18n(),utils=trpc.useUtils();const query=trpc.companyBilling.getPayout.useQuery({id,accountId});
 const review=trpc.companyBilling.reviewPayout.useMutation(),sent=trpc.companyBilling.markSent.useMutation(),withdraw=trpc.companyBilling.withdrawPayout.useMutation(),confirm=trpc.companyBilling.confirmPayout.useMutation(),addNote=trpc.companyBilling.payoutNote.useMutation();
 const [action,setAction]=useState<Action|null>(null),[note,setNote]=useState(''),[details,setDetails]=useState(initialPaymentDetails),[ready,setReady]=useState(false),[error,setError]=useState<string|null>(null);
 const busy=review.isPending||sent.isPending||withdraw.isPending||confirm.isPending||addNote.isPending;
 if(query.isPending)return <Loading/>;const p=query.data;if(!p)return <Screen><Header/><Notice tone="red">{errorText(query.error)}</Notice><Button label={t('common.retry')} onPress={()=>{void query.refetch();}}/></Screen>;
 const admin=p.isAdmin&&!p.isRecipient;
 function choose(next:Action){setAction(next);setNote('');setReady(false);setDetails(initialPaymentDetails());setError(null);}
 async function save(){if(!action)return;try{const input={id,version:p!.version,note};if(action==='sent')await sent.mutateAsync({...input,method:details.method,provider:details.provider,reference:details.reference,paidAt:paymentTimestamp(details)!});else if(action==='withdraw')await withdraw.mutateAsync(input);else if(action==='note')await addNote.mutateAsync(input);else if(action==='confirmed'||action==='disputed')await confirm.mutateAsync({...input,decision:action});else await review.mutateAsync({...input,action});setAction(null);setNote('');}catch(e){setError(errorText(e));}finally{await utils.companyBilling.invalidate();}}
 const valid=note.trim().length>=10&&(action!=='sent'||validPayment(details));
 return <Screen><Header/><Body muted>{p.companyName}</Body><Title>{companyMoney(p.amountMinor)}</Title><Body>{t(`billing.status.${p.status}`)}</Body><Notice>{t('billing.manual')}</Notice><Body muted>{t('billing.payoutHint')}</Body>
 <CompanyProofs kind="payout" targetId={id} accountId={accountId} version={p.version} proofs={p.proofs} canUpload={admin&&p.status==='approved'} onUploaded={()=>utils.companyBilling.invalidate()}/>
 {p.provider&&p.reference?<Body>{p.provider} · {p.reference}</Body>:null}
 <MoncashTransfer kind="company" payoutId={id} canSend={admin&&p.status==='approved'} recipientWaiting={p.isRecipient&&['requested','approved'].includes(p.status)} onChanged={()=>utils.companyBilling.invalidate()}/>
 {!action?<>
 {admin&&p.status==='requested'?<>{p.canApprove?<Button label={t('billing.approvePayout')} variant="lime" disabled={busy} onPress={()=>choose('approved')}/>:null}<Button label={t('billing.rejectPayout')} variant="secondary" disabled={busy} onPress={()=>choose('rejected')}/></>:null}
 {admin&&p.status==='approved'?<><Button label={t('billing.markSent')} disabled={busy||!p.proofs.length} onPress={()=>choose('sent')}/><Button label={t('billing.cancelPayout')} variant="secondary" onPress={()=>choose('cancelled')}/></>:null}
 {(p.isRecipient||p.createdBy===accountId)&&p.status==='requested'?<Button label={t('billing.withdraw')} variant="ghost" onPress={()=>choose('withdraw')}/>:null}
 {p.isRecipient&&['sent','confirmed','disputed'].includes(p.status)?<><Notice>{t('billing.recipientHint')}</Notice>{p.status!=='confirmed'?<Button label={t('billing.confirmReceipt')} variant="lime" onPress={()=>choose('confirmed')}/>:null}{p.status!=='disputed'?<Button label={t('billing.disputePayout')} variant="secondary" onPress={()=>choose('disputed')}/>:null}</>:null}
 {admin?<Button label={t('billing.addNote')} variant="ghost" onPress={()=>choose('note')}/>:null}
 </>:<Card className="gap-4">{action==='sent'&&!ready?<PaymentFields value={details} onChange={v=>{setDetails(v);setReady(false);}} busy={busy}/>:null}{!ready?<Field label={t('billing.note')} value={note} maxLength={700} multiline editable={!busy} onChangeText={setNote}/>:<><Notice tone="amber">{t('billing.reviewConfirm')}</Notice><Body>{companyMoney(p.amountMinor)}</Body>{action==='sent'?<Body>{details.provider} · {details.reference} · {details.date} {details.time}</Body>:null}<Body>{note}</Body></>}{ready?<Button label={t('billing.confirm')} loading={busy} disabled={!valid} onPress={()=>{void save();}}/>:<Button label={t('funds.reviewRecord')} disabled={!valid} onPress={()=>setReady(true)}/>}<Button label={t('billing.back')} variant="ghost" disabled={busy} onPress={()=>{if(ready)setReady(false);else setAction(null);}}/></Card>}
 {error?<Notice tone="red">{error}</Notice>:null}{p.status==='disputed'?<Notice tone="amber">{t('billing.disputeHint')}</Notice>:null}<BillingHistory entries={p.history}/><Button label={t('teams.refresh')} variant="ghost" onPress={()=>{void query.refetch();}}/></Screen>;
}
