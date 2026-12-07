import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect,useState } from 'react';
import { View } from 'react-native';
import { Body,Button,Card,Loading,Notice,Section,Text } from './ui';
import { useI18n } from '~/lib/i18n';
import { readPrivateImage,chooseReceipt,uploadPrivateImage } from '~/lib/receipts';
import { formatWhen } from '~/lib/format';
import { trpc } from '~/lib/trpc';
import { companyBillingStrings } from '~/lib/company-billing-strings';
export function companyMoney(amount:number) {return new Intl.NumberFormat('fr-HT',{style:'currency',currency:'HTG'}).format(amount/100);}
export function BillingHistory({entries}:{entries:{version:number;action:string;at:number;note:string}[]}) {
 const {t}=useI18n();return <Section title={t('billing.history')}>{[...entries].reverse().map((h,index)=><View key={`${h.version}:${index}`} className="gap-1"><Body>{companyBillingStrings.action[h.action as keyof typeof companyBillingStrings.action]??h.action} · {formatWhen(h.at)}</Body>{h.note&&h.action!=='proof_added'?<Body muted>{h.note}</Body>:null}</View>)}</Section>;
}
function Proof({id,index}:{id:string;index:number}) {
 const {t,errorText}=useI18n();const [open,setOpen]=useState(false),[uri,setUri]=useState<string|null>(null),[error,setError]=useState<string|null>(null);
 useEffect(()=>{setUri(null);setError(null);if(!open)return;let cancelled=false;void readPrivateImage(`/api/company-documents/file/${id}`).then(v=>{if(!cancelled)setUri(v);}).catch(e=>{if(!cancelled)setError(errorText(e));});return()=>{cancelled=true;};},[id,open,errorText]);
 return <View className="gap-2"><Button small variant="secondary" label={t(open?'billing.closeProof':'billing.viewProof',{n:index+1})} onPress={()=>setOpen(!open)}/>{error?<Notice tone="red">{error}</Notice>:null}{open&&!uri&&!error?<Loading/>:null}{open&&uri?<Image source={{uri}} style={{width:'100%',height:360,borderRadius:20}} contentFit="contain" cachePolicy="none" accessibilityLabel={t('billing.proofImage',{n:index+1})}/>:null}</View>;
}
export function CompanyProofs({proofs,kind,targetId,version,accountId,canUpload,onUploaded}:{proofs:{id:string}[];kind:'payment'|'payout'|'pickup';targetId:string;version:number;accountId:string;canUpload?:boolean;onUploaded:()=>Promise<unknown>}) {
 const {t,errorText}=useI18n();const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 async function attach(source:'camera'|'library'){setBusy(true);setError(null);try{const uri=await chooseReceipt(source);if(uri)await uploadPrivateImage(`/api/company-documents/${kind}/${targetId}`,version,uri);}catch(e){setError(errorText(e));}finally{await onUploaded();setBusy(false);}}
 return <Section title={t('billing.proofs')}><Body muted>{t('billing.proofHint')}</Body>{proofs.map((f,index)=><Proof key={`${accountId}:${f.id}`} id={f.id} index={index}/>)}{error?<Notice tone="red">{error}</Notice>:null}{canUpload&&kind!=='pickup'&&proofs.length<3?<><Button small label={t('billing.proofCamera')} variant="secondary" loading={busy} onPress={()=>{void attach('camera');}}/><Button small label={t('billing.proofLibrary')} variant="secondary" disabled={busy} onPress={()=>{void attach('library');}}/></>:null}</Section>;
}
export function RequestInvoices({requestId,accountId,allowIssue=true}:{requestId:string;accountId:string;allowIssue?:boolean}) {
 const {t,errorText}=useI18n();const query=trpc.companyBilling.forRequest.useInfiniteQuery({requestId,accountId},{getNextPageParam:p=>p.nextCursor??undefined});
 return <Section title={t('billing.invoices')}>{query.error?<Notice tone="red">{errorText(query.error)}</Notice>:null}{query.isPending?<Loading/>:null}{query.data?.pages.flatMap(p=>p.items).map(i=><Card key={i.id} className="gap-2"><Text className="font-display text-[24px] text-ink">{companyMoney(i.grossMinor)}</Text><Body>{i.periodStart} → {i.periodEnd}</Body><Body muted>{t(`billing.status.${i.status}`)}</Body><Button label={t('billing.open')} variant="secondary" onPress={()=>router.push(`/invoices/${i.id}`)}/></Card>)}{query.data?.pages[0]?.items.length===0?<Body muted>{t('billing.empty')}</Body>:null}{allowIssue&&query.data?.pages[0]?.isAdmin?<Button label={t('billing.issue')} onPress={()=>router.push(`/admin/invoice/${requestId}`)}/>:null}{query.hasNextPage?<Button small label={t('teams.more')} loading={query.isFetchingNextPage} onPress={()=>{void query.fetchNextPage();}}/>:null}</Section>;
}
