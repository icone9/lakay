import {beforeEach,describe,expect,it,vi} from 'vitest';
import {companyInvoices,companyPayments,companyPickups,companyPayouts,companyDocuments,collectionProviders,collectionPlans,collectionRequests,householdAddresses,manualPayouts,fundContributions,users} from '@lakay/db';
import {haitiDate} from '@lakay/db/recurrence';
import {eq,sql} from 'drizzle-orm';
import {testKit,type TestKit} from './test-kit';
import {createApp} from './app';
import type {Services,SessionUser} from './lib/context';
let k:TestKit;
beforeEach(async()=>{k=await testKit();});
const note='Verified against the service collection account.';
const details=(ref:string)=>({method:'bank' as const,provider:'Test bank',reference:ref,paidAt:Date.now()-60000,note});
async function setup() {
 const customer=await k.makeUser('Customer'),owner=await k.makeUser('Company'),admin=await k.makeUser('Admin A','admin'),adminB=await k.makeUser('Admin B','admin'),other=await k.makeUser('Other');
 await k.db.insert(collectionProviders).values({id:'company',ownerId:owner.id,clientId:'provider-client',name:'Koleksyon',description:'Household collections',contactPhone:'+50937000001',disposalPolicy:'Declared waste destination',serviceAreas:[{communityId:'delmas',details:'Delmas 33'}],status:'approved'});
 await k.db.insert(collectionPlans).values({id:'plan',providerId:'company',clientId:'plan-client',name:'Weekly',description:'Weekly household collection',priceMinor:100001,weekdays:[1,4],windowStart:'08:00',windowEnd:'12:00',bagsPerPickup:3,acceptedWaste:'Fatra kay',excludedWaste:'Fatra medikal',terms:'Terms for missed pickups and cancellation.',status:'published'});
 const a=await k.as(customer).households.createAddress({clientId:'address-client',label:'Lakay',contactName:'Household',contactPhone:'+50937000002',communityId:'delmas',street:'Delmas 33, kay 12',landmark:'School',instructions:'Call at gate',lat:18.55,lng:-72.3});
 const start=new Date(Date.parse(`${haitiDate()}T12:00:00Z`)+2*86400000).toISOString().slice(0,10);
 const request=await k.as(customer).households.request({clientId:'request-client',planId:'plan',planVersion:1,providerVersion:1,addressId:a.id,addressVersion:1,startDate:start,consent:true});
 await k.as(owner).households.decide({id:request.id,version:1,action:'accept',note,confirmCoverage:true,confirmCapacity:true});
 const issueInput={requestId:request.id,periodStart:start,paymentInstructions:'Use the dedicated Lakay service collection account; contact the pilot operator.',clientId:'invoice-client',note};
 const invoice=await k.as(admin).companyBilling.issue(issueInput);
 const c=k.as(customer),p=k.as(owner),aApi=k.as(admin),bApi=k.as(adminB);
 const read=()=>c.companyBilling.getInvoice({id:invoice.id,accountId:customer.id});
 const objects=new Map<string,ArrayBuffer>();let sequence=0;
 function app(user:SessionUser|null) {const s={db:k.db,config:{NODE_ENV:'test',APP_URL:'http://api.test',WEB_APP_URL:'http://web.test',AUTH_SECRET:'test'},auth:{api:{getSession:async()=>user?{user}:null}},storage:{get:async()=>null},receiptStorage:{put:async(key:string,body:ArrayBuffer)=>{objects.set(key,body);},get:async(key:string)=>objects.has(key)?{body:objects.get(key)!,contentType:'image/jpeg'}:null}} as unknown as Services;return createApp(()=>s);}
 async function upload(user:SessionUser,kind:string,target:string,version:number,tag?:number) {const form=new FormData();form.append('version',String(version));form.append('file',new File([new Uint8Array([255,216,255,tag??++sequence,1,2])],'proof.jpg',{type:'image/jpeg'}));return app(user).request(`/api/company-documents/${kind}/${target}`,{method:'POST',body:form});}
 async function consent(){await p.companyBilling.acceptInvoice({id:invoice.id,version:1,consent:true});await c.companyBilling.acceptInvoice({id:invoice.id,version:2,consent:true});}
 async function paid(){await consent();const pay=await c.companyBilling.reportPayment({...details('incoming-1'),invoiceId:invoice.id,amountMinor:100001,clientId:'payment-client'});expect((await upload(customer,'payment',pay.id,1)).status).toBe(200);await aApi.companyBilling.reviewPayment({id:pay.id,version:2,decision:'verified',confirmedReceipt:true,note});return pay;}
 async function earnOne(){const i=await read();const job=i.pickups[0]!;const now=vi.spyOn(Date,'now').mockReturnValue(job.startsAt.getTime()+3600000);try{expect((await upload(owner,'pickup',job.id,1)).status).toBe(200);await p.companyBilling.completePickup({id:job.id,version:2,lat:18.55,lng:-72.3,bags:2,note});await c.companyBilling.decidePickup({id:job.id,version:3,action:'confirmed',note});}finally{now.mockRestore();}return job;}
 return {customer,owner,admin,adminB,other,c,p,aApi,bApi,request,invoice,issueInput,read,app,upload,consent,paid,earnOne};
}
describe('separate commercial billing ledger',()=>{
 it('sends an approved company payout through MonCash without an uploaded proof',async()=>{
  const s=await setup();await s.paid();const j=await s.earnOne();
  const payout=await s.p.companyBilling.requestPayout({providerId:'company',amountMinor:j.companyMinor,clientId:'moncash-payout',note});
  await expect(s.aApi.payments.sendPayout({kind:'company',payoutId:payout.id})).rejects.toThrow('wrong_status');
  await s.bApi.companyBilling.reviewPayout({id:payout.id,version:1,action:'approved',note});
  await k.db.update(users).set({phoneNumber:'+50937009999',phoneNumberVerified:true}).where(eq(users.id,s.owner.id));
  await s.p.payments.setDestination({msisdn:'+509 3700 9999'});
  expect(await s.aApi.payments.sendPayout({kind:'company',payoutId:payout.id})).toMatchObject({status:'paid',receiver:'•••• 9999'});
  const sent=await s.p.companyBilling.getPayout({id:payout.id,accountId:s.owner.id});
  expect(sent).toMatchObject({status:'sent',method:'online',provider:'Icone Pay'});
  await expect(s.aApi.companyBilling.markSent({...details('outgoing-twice'),id:payout.id,version:sent.version})).rejects.toThrow();
  await s.p.companyBilling.confirmPayout({id:payout.id,version:sent.version,decision:'confirmed',note});
 });
 it('requires company fee agreement and customer consent before a full payment can be reported',async()=>{
  const s=await setup();const i=await s.read();expect(i.grossMinor).toBe(100001);expect(i.feeMinor).toBe(10000);expect(i.companyMinor).toBe(90001);
  expect(await s.aApi.companyBilling.issue(s.issueInput)).toEqual(s.invoice);
  await expect(s.aApi.companyBilling.issue({...s.issueInput,clientId:'overlap-invoice'})).rejects.toThrow('billing_unavailable');
  await expect(s.c.companyBilling.acceptInvoice({id:i.id,version:1,consent:true})).rejects.toThrow('billing_consent');
  await expect(s.c.companyBilling.reportPayment({...details('early'),invoiceId:i.id,amountMinor:100001,clientId:'early-payment'})).rejects.toThrow();
  await s.consent();await expect(s.c.companyBilling.reportPayment({...details('partial'),invoiceId:i.id,amountMinor:1,clientId:'partial-payment'})).rejects.toThrow('billing_full_amount');
  await expect(s.c.households.decide({id:s.request.id,version:2,action:'cancel',note})).rejects.toThrow('billing_cancel_first');
  await expect(k.as(s.other).companyBilling.getInvoice({id:i.id,accountId:s.other.id})).rejects.toThrow('not_found');
 });
 it('keeps proof private and requires independent receipt verification rather than a screenshot alone',async()=>{
  const s=await setup();await s.consent();const pay=await s.aApi.companyBilling.reportPayment({...details('manual-record'),invoiceId:s.invoice.id,amountMinor:100001,clientId:'manual-record-client'});
  await expect(s.aApi.companyBilling.reviewPayment({id:pay.id,version:1,decision:'verified',confirmedReceipt:true,note})).rejects.toThrow('billing_independent');
  await expect(s.bApi.companyBilling.reviewPayment({id:pay.id,version:1,decision:'verified',confirmedReceipt:true,note})).rejects.toThrow('billing_unavailable');
  expect((await s.upload(s.customer,'payment',pay.id,1,99)).status).toBe(200);
  const invoice=await s.read(),proof=invoice.payments[0]!.proofs[0]!.id;
  for(const user of [null,s.other,s.owner])expect((await s.app(user).request(`/api/company-documents/file/${proof}`)).status).not.toBe(200);
  const file=await s.app(s.customer).request(`/api/company-documents/file/${proof}`);expect(file.status).toBe(200);expect(file.headers.get('cache-control')).toBe('private, no-store');
  expect((await s.app(s.customer).request(`/api/company-documents/file/${proof}`,{headers:{Origin:'https://untrusted.test'}})).status).toBe(403);
  await expect(s.bApi.companyBilling.reviewPayment({id:pay.id,version:2,decision:'verified',note})).rejects.toThrow('billing_verify_check');
  await s.bApi.companyBilling.reviewPayment({id:pay.id,version:2,decision:'verified',confirmedReceipt:true,note});
  expect((await s.p.companyBilling.getInvoice({id:s.invoice.id,accountId:s.owner.id})).payments).toEqual([]);
 });
 it('creates each paid pickup once, holds prepaid funds, and releases only confirmed company earnings',async()=>{
  const s=await setup(),pay=await s.paid();const invoice=await s.read();expect(invoice.status).toBe('paid');expect(invoice.pickups.length).toBe(invoice.windows.length);
  await s.aApi.companyBilling.reviewPayment({id:pay.id,version:2,decision:'verified',confirmedReceipt:true,note});expect((await s.read()).pickups).toHaveLength(invoice.pickups.length);
  const before=await s.p.companyBilling.companyAccount({providerId:'company',accountId:s.owner.id});expect(before.balance.availableMinor).toBe(0);expect(before.balance.heldForServiceMinor).toBe(100001);
  await expect(s.p.companyBilling.requestPayout({providerId:'company',amountMinor:1,clientId:'unearned-payout',note})).rejects.toThrow('billing_insufficient');
  const j=await s.earnOne();const after=await s.p.companyBilling.companyAccount({providerId:'company',accountId:s.owner.id});expect(after.balance.availableMinor).toBe(j.companyMinor);expect(after.balance.feeEarnedMinor).toBe(j.grossMinor-j.companyMinor);
  expect(await k.db.select().from(manualPayouts)).toHaveLength(0);expect(await k.db.select().from(fundContributions)).toHaveLength(0);
  await expect(s.bApi.companyBilling.reversePayment({id:pay.id,version:3,note})).rejects.toThrow('billing_correction');
 });
 it('prevents overspending, requires independent payout approval/proof and reserves disputed transfers as spent',async()=>{
  const s=await setup();await s.paid();const j=await s.earnOne();
  const attempts=await Promise.allSettled(['payout-race-a','payout-race-b'].map(clientId=>s.aApi.companyBilling.requestPayout({providerId:'company',amountMinor:j.companyMinor,clientId,note})));
  expect(attempts.filter(a=>a.status==='fulfilled')).toHaveLength(1);const payout=(attempts.find(a=>a.status==='fulfilled') as PromiseFulfilledResult<{id:string}>).value;
  await expect(s.aApi.companyBilling.reviewPayout({id:payout.id,version:1,action:'approved',note})).rejects.toThrow('billing_independent');
  await s.bApi.companyBilling.reviewPayout({id:payout.id,version:1,action:'approved',note});
  await expect(s.aApi.companyBilling.markSent({...details('outgoing-1'),id:payout.id,version:2})).rejects.toThrow('billing_evidence');
  expect((await s.upload(s.admin,'payout',payout.id,2)).status).toBe(200);
  await s.aApi.companyBilling.markSent({...details('outgoing-1'),id:payout.id,version:3});
  await expect(s.bApi.companyBilling.confirmPayout({id:payout.id,version:4,decision:'confirmed',note})).rejects.toThrow('billing_recipient');
  await s.p.companyBilling.confirmPayout({id:payout.id,version:4,decision:'disputed',note});
  expect((await s.p.companyBilling.companyAccount({providerId:'company',accountId:s.owner.id})).balance.availableMinor).toBe(0);
  await s.aApi.companyBilling.payoutNote({id:payout.id,version:5,note:'Investigated with provider; external transfer located.'});
  await s.p.companyBilling.confirmPayout({id:payout.id,version:6,decision:'confirmed',note});
  const final=await s.p.companyBilling.getPayout({id:payout.id,accountId:s.owner.id});expect(final.status).toBe('confirmed');expect(final.amountMinor).toBe(j.companyMinor);
  await expect(k.as(s.other).companyBilling.getPayout({id:payout.id,accountId:s.other.id})).rejects.toThrow('not_found');
 });
 it('holds disputed work until an independent resolution and releases cancelled payout reservations',async()=>{
  const s=await setup();await s.paid();const j=(await s.read()).pickups[0]!;
  const clock=vi.spyOn(Date,'now').mockReturnValue(j.startsAt.getTime()+3600000);
  try{
   expect((await s.upload(s.owner,'pickup',j.id,1,77)).status).toBe(200);
   await expect(s.p.companyBilling.completePickup({id:j.id,version:2,lat:19,lng:-72.3,bags:2,note})).rejects.toThrow('billing_pickup_location');
   await s.p.companyBilling.completePickup({id:j.id,version:2,lat:18.55,lng:-72.3,bags:2,note});
   await s.c.companyBilling.decidePickup({id:j.id,version:3,action:'disputed',note});
   expect((await s.p.companyBilling.companyAccount({providerId:'company',accountId:s.owner.id})).balance.availableMinor).toBe(0);
   await expect(s.p.companyBilling.decidePickup({id:j.id,version:4,action:'confirmed',note})).rejects.toThrow('wrong_status');
   await s.aApi.companyBilling.decidePickup({id:j.id,version:4,action:'confirmed',note});
   const payout=await s.p.companyBilling.requestPayout({providerId:'company',amountMinor:j.companyMinor,clientId:'withdraw-test',note});
   await s.p.companyBilling.withdrawPayout({id:payout.id,version:1,note});
   expect((await s.p.companyBilling.companyAccount({providerId:'company',accountId:s.owner.id})).balance.availableMinor).toBe(j.companyMinor);
   await expect(s.c.companyBilling.decidePickup({id:j.id,version:5,action:'disputed',note})).rejects.toThrow('wrong_status');
  }finally{clock.mockRestore();}
 });
 it('rejects reused evidence and prevents another company from seeing or spending earnings',async()=>{
  const s=await setup();await s.consent();const pay=await s.c.companyBilling.reportPayment({...details('proof-test'),invoiceId:s.invoice.id,amountMinor:100001,clientId:'proof-test-client'});
  expect((await s.upload(s.customer,'payment',pay.id,1,55)).status).toBe(200);
  await s.aApi.companyBilling.reviewPayment({id:pay.id,version:2,decision:'verified',confirmedReceipt:true,note});
  const j=(await s.read()).pickups[0]!;
  expect((await s.upload(s.owner,'pickup',j.id,1,55)).status).toBe(409);
  await expect(k.as(s.other).companyBilling.companyAccount({providerId:'company',accountId:s.other.id})).rejects.toThrow('not_found');
  await expect(k.as(s.other).companyBilling.requestPayout({providerId:'company',amountMinor:1,clientId:'steal-funds',note})).rejects.toThrow('not_found');
  await k.db.update(collectionProviders).set({status:'suspended',version:2,history:[{version:1,actorId:s.admin.id,action:'approved',at:Date.now(),note:''},{version:2,actorId:s.admin.id,action:'suspended',at:Date.now(),note}]}).where(eq(collectionProviders.id,'company'));
  expect((await s.p.companyBilling.companyAccount({providerId:'company',accountId:s.owner.id})).canRequest).toBe(false);
 });
 it('rejects premature service evidence and permits a fresh replacement before completing late work',async()=>{
  const s=await setup();await s.paid();const j=(await s.read()).pickups[0]!;
  expect((await s.upload(s.owner,'pickup',j.id,1,81)).status).toBe(409);
  const clock=vi.spyOn(Date,'now').mockReturnValue(j.startsAt.getTime()+3600000);
  try{
   expect((await s.upload(s.owner,'pickup',j.id,1,82)).status).toBe(200);
   clock.mockReturnValue(j.startsAt.getTime()+26*3600000);
   await expect(s.p.companyBilling.completePickup({id:j.id,version:2,lat:18.55,lng:-72.3,bags:2,note})).rejects.toThrow('billing_evidence');
   expect((await s.upload(s.owner,'pickup',j.id,2,83)).status).toBe(200);
   await s.p.companyBilling.completePickup({id:j.id,version:3,lat:18.55,lng:-72.3,bags:2,note});
   await s.c.companyBilling.decidePickup({id:j.id,version:4,action:'confirmed',note});
  }finally{clock.mockRestore();}
 });
 it('allows an independent correction before any earnings, preserving history and cancelling unpaid work',async()=>{
  const s=await setup(),pay=await s.paid();await expect(s.aApi.companyBilling.reversePayment({id:pay.id,version:3,note})).rejects.toThrow('billing_independent');
  await s.bApi.companyBilling.reversePayment({id:pay.id,version:3,note});const i=await s.read();expect(i.status).toBe('void');expect(i.pickups.every(j=>j.status==='cancelled')).toBe(true);expect(i.payments[0]!.status).toBe('reversed');
  expect((await s.p.companyBilling.companyAccount({providerId:'company',accountId:s.owner.id})).balance.receivedMinor).toBe(0);
  await s.c.households.decide({id:s.request.id,version:2,action:'cancel',note});
 });
 it('rejects a transfer already classified as a cleanup donation and prevents immutable balance tampering',async()=>{
  const s=await setup();await s.consent();const d=details('same-reference');
  await s.aApi.funds.recordContribution({campaignId:null,clientId:'donation-client',amountMinor:100001,donorName:'Test',method:d.method,provider:d.provider,reference:d.reference,receivedAt:d.paidAt,note});
  const p=await s.c.companyBilling.reportPayment({...d,invoiceId:s.invoice.id,amountMinor:100001,clientId:'duplicate-money'});expect((await s.upload(s.customer,'payment',p.id,1)).status).toBe(200);
  await expect(s.aApi.companyBilling.reviewPayment({id:p.id,version:2,decision:'verified',confirmedReceipt:true,note})).rejects.toThrow('billing_duplicate');
  expect((await s.read()).status).toBe('accepted');
  await expect(k.db.update(companyInvoices).set({grossMinor:1}).where(eq(companyInvoices.id,s.invoice.id))).rejects.toThrow();
  await expect(k.db.update(companyPayments).set({amountMinor:1}).where(eq(companyPayments.id,p.id))).rejects.toThrow();
 });
});

describe('billing notifications',()=>{
 it('walks the company, the customer and independent admins through invoice, payment and payout',async()=>{
  const s=await setup();await s.paid();const j=await s.earnOne();
  const payout=await s.p.companyBilling.requestPayout({providerId:'company',amountMinor:j.companyMinor,clientId:'notify-payout',note});
  await s.aApi.companyBilling.reviewPayout({id:payout.id,version:1,action:'approved',note});
  expect((await s.upload(s.adminB,'payout',payout.id,2)).status).toBe(200);
  await s.aApi.companyBilling.markSent({...details('outgoing-notify'),id:payout.id,version:3});
  await k.settle();
  const of=(kind:string)=>k.sent.filter(n=>n.kind===kind);
  expect(of('invoice_issued')).toMatchObject([{recipients:[s.owner.id],path:`/invoices/${s.invoice.id}`}]);
  expect(of('invoice_ready')).toMatchObject([{recipients:[s.customer.id]}]);
  expect(new Set(of('admin_review_payment')[0]!.recipients)).toEqual(new Set([s.admin.id,s.adminB.id]));
  expect(of('payment_reviewed')).toMatchObject([{recipients:[s.customer.id],title:'Peman ou verifye'}]);
  expect(new Set(of('admin_review_payout')[0]!.recipients)).toEqual(new Set([s.admin.id,s.adminB.id]));
  expect(of('company_payout').map(n=>n.title)).toEqual(['Demann peman ou apwouve','Lakay voye lajan ou']);
  expect(of('company_payout').every(n=>n.recipients.length===1&&n.recipients[0]===s.owner.id)).toBe(true);
  expect(JSON.stringify(k.sent)).not.toMatch(/outgoing-notify|incoming-1|100001/);
 });
});
