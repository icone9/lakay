import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { companyMoney } from '~/components/company-billing';
import { AdminGate } from '~/components/admin-gate';
import { UnappliedPayments } from '~/components/online-payment';
import { Body,Button,Card,Chip,Header,Loading,Notice,Screen,Section,Text,Title } from '~/components/ui';
import { authClient } from '~/lib/auth';
import { useI18n } from '~/lib/i18n';
import { trpc } from '~/lib/trpc';
export default function BillingAdmin(){return <AdminGate><Queue/></AdminGate>;}
function Queue(){const {t,errorText}=useI18n();const accountId=authClient.useSession().data?.user.id??'';const [kind,setKind]=useState<'payments'|'payouts'|'pickups'>('payments');
 const query=trpc.companyBilling.adminQueue.useInfiniteQuery({accountId,kind},{getNextPageParam:p=>p.nextCursor??undefined});const requests=trpc.companyBilling.adminRequests.useInfiniteQuery({accountId},{getNextPageParam:p=>p.nextCursor??undefined});
 return <Screen><Header/><Title>{t('billing.admin')}</Title><Notice>{t('billing.separate')}</Notice><View className="flex-row flex-wrap gap-2">{(['payments','payouts','pickups'] as const).map(v=><Chip key={v} label={t(`billing.${v}`)} selected={v===kind} onPress={()=>setKind(v)}/>)}</View>
 {query.error?<Notice tone="red">{errorText(query.error)}</Notice>:null}{query.isPending?<Loading/>:null}{query.data?.pages.flatMap<(NonNullable<typeof query.data>["pages"][number]["items"][number])>(p=>p.items).map((r,index)=><Button key={`${r.id}:${index}`} label={`${r.name} · ${companyMoney(r.amountMinor)} · ${t(`billing.status.${r.status}`)}`} variant="secondary" onPress={()=>router.push(r.target==='invoice'?`/invoices/${r.id}`:r.target==='pickup'?`/service-pickups/${r.id}`:`/company-payouts/${r.id}`)}/>)}{query.hasNextPage?<Button label={t('teams.more')} onPress={()=>{void query.fetchNextPage();}}/>:null}
 <UnappliedPayments/>
 <Section title={t('billing.issue')}>{requests.error?<Notice tone="red">{errorText(requests.error)}</Notice>:null}{requests.data?.pages.flatMap(p=>p.items).map(r=><Card key={r.id} className="gap-2"><Text className="text-[18px] font-bold text-ink">{r.provider.name}</Text><Body>{r.customerName} · {r.plan.name}</Body><Button label={t('billing.invoices')} variant="secondary" onPress={()=>router.push(`/admin/invoice/${r.id}`)}/></Card>)}{requests.hasNextPage?<Button label={t('teams.more')} onPress={()=>{void requests.fetchNextPage();}}/>:null}</Section><Button label={t('teams.refresh')} variant="ghost" onPress={()=>{void query.refetch();void requests.refetch();}}/></Screen>;
}
