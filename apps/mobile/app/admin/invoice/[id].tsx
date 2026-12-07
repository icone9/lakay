import { haitiDate } from '@lakay/db/recurrence';
import { router,useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RequestInvoices } from '~/components/company-billing';
import { authClient } from '~/lib/auth';
import { AdminGate } from '~/components/admin-gate';
import { Body,Button,Field,Header,Notice,Screen,Title } from '~/components/ui';
import { useI18n } from '~/lib/i18n';
import { newClientId } from '~/lib/queue-policy';
import { trpc } from '~/lib/trpc';
export default function IssueInvoice(){const {id}=useLocalSearchParams<{id:string}>();return <AdminGate><Form key={id} requestId={id}/></AdminGate>;}
function Form({requestId}:{requestId:string}) {
 const accountId=authClient.useSession().data?.user.id??'';const {t,errorText}=useI18n();const [start,setStart]=useState(haitiDate()),[instructions,setInstructions]=useState(''),[note,setNote]=useState(''),[clientId]=useState(newClientId);const issue=trpc.companyBilling.issue.useMutation();const utils=trpc.useUtils();
 async function save(){try{const r=await issue.mutateAsync({requestId,periodStart:start,paymentInstructions:instructions,note,clientId});await utils.companyBilling.invalidate();router.replace(`/invoices/${r.id}`);}catch{/* keep fields */}}
 return <Screen><Header/><Title>{t('billing.issue')}</Title><RequestInvoices requestId={requestId} accountId={accountId} allowIssue={false}/><Notice>{t('billing.instructionsHint')}</Notice><Body muted>{t('billing.companyFirst')}</Body><Field label={t('billing.periodStart')} value={start} maxLength={10} onChangeText={setStart} editable={!issue.isPending}/><Field label={t('billing.instructions')} value={instructions} maxLength={1000} multiline onChangeText={setInstructions} editable={!issue.isPending}/><Field label={t('billing.note')} value={note} maxLength={700} multiline onChangeText={setNote} editable={!issue.isPending}/>{issue.error?<Notice tone="red">{errorText(issue.error)}</Notice>:null}<Button label={t('billing.issue')} variant="lime" loading={issue.isPending} disabled={note.trim().length<10||instructions.trim().length<10} onPress={()=>{void save();}}/></Screen>;
}
