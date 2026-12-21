import { campaignClaims, cleanups, fundContributions, manualPayouts, paymentProofs, teamMembers } from "@lakay/db";
import { eq, and } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app";
import type { Services, SessionUser } from "./lib/context";
import { testKit, type TestKit } from "./test-kit";
let kit:TestKit;
beforeEach(async()=>{kit=await testKit();});
async function setup() {
  const owner=await kit.makeUser('owner'),admin=await kit.makeUser('admin','admin'),member=await kit.makeUser('member'),other=await kit.makeUser('other');
  const team=await kit.as(owner).teams.create({name:'Ekip Delmas',communityId:'delmas',clientId:'funds-team'});await kit.as(member).teams.join(team);
  const cleanup=await kit.as(owner).cleanups.create({teamId:team.id,title:'Netwaye mache a',lat:18.54,lng:-72.3,startsAt:Date.now()+60000});
  const campaign=await kit.as(owner).campaigns.create({cleanupId:cleanup.id,title:'Kanpay tès la',description:'Yon kanpay pou travay verifye.',completionCriteria:'Foto anvan/apre ak prèv fatra yo ale.',budget:[{category:'compensation',label:'Travay ekip la',amountMinor:200000,recipient:'Ekip Delmas'}]});
  await kit.as(owner).campaigns.submit({...campaign,version:1});await kit.as(admin).campaigns.review({...campaign,version:2,decision:'approved',note:'Bidjè a rezonab.'});
  // The existing cleanup verification workflow is tested separately.
  await kit.db.update(cleanups).set({status:'verified',beforePhotoId:await kit.makePhoto(owner.id),afterPhotoId:await kit.makePhoto(owner.id),disposal:'truck'}).where(eq(cleanups.id,cleanup.id));
  const claim=await kit.as(owner).claims.create({campaignId:campaign.id,budgetIndex:0,description:'Travay ekip la fin verifye.',allocations:[{userId:owner.id,kind:'individual',amountMinor:150000},{userId:member.id,kind:'team',amountMinor:50000}]});
  await kit.as(owner).claims.submit({...claim,version:1});await kit.as(admin).claims.review({...claim,version:2,decision:'approved',note:'Travay la ak montan yo verifye.'});
  const receivedAt=Date.now()-5000,paidAt=Date.now()-1000;
  const incoming={campaignId:campaign.id,clientId:'contribution-one',amountMinor:150000,donorName:'Donatè prive',method:'bank' as const,provider:'Bank lokal',reference:'IN-001',receivedAt,note:'Lajan resevwa deyò app la.'};
  const contribution=(values:Partial<typeof incoming>={})=>kit.as(admin).funds.recordContribution({...incoming,...values});
  const reserve=(values:Partial<{claimId:string;recipientId:string;amountMinor:number;clientId:string}>={})=>kit.as(admin).funds.reservePayout({claimId:claim.id,recipientId:owner.id,amountMinor:60000,clientId:'payout-one',note:'Premye pati montan apwouve a.',...values});
  const get=(id:string,as=admin)=>kit.as(as).funds.getPayout({id,accountId:as.id});
  const balance=()=>kit.as(null).funds.publicBalance({campaignId:campaign.id});
  const memory=new Map<string,ArrayBuffer>();const accounts=[owner,admin,member,other];
  const services={db:kit.db,config:{NODE_ENV:'test',APP_URL:'http://t',AUTH_SECRET:'x'},auth:{api:{getSession:async({headers}:{headers:Headers})=>{const user=accounts.find(u=>u.id===headers.get('x-user'));return user?{user}:null;}}},
    storage:{get:async()=>({body:new Uint8Array([1]).buffer,contentType:'image/jpeg'}),put:async()=>{}},
    receiptStorage:{put:async(k:string,b:ArrayBuffer)=>{memory.set(k,b);},get:async(k:string)=>memory.has(k)?{body:memory.get(k)!,contentType:'image/jpeg'}:null}} as unknown as Services;
  const app=createApp(()=>services);
  async function upload(payoutId:string,version:number,as:SessionUser|null=admin,salt=1) {
    const form=new FormData();form.append('version',String(version));form.append('file',new File([new Uint8Array([255,216,255,salt,255,217])],'proof.jpg',{type:'image/jpeg'}));
    return app.request(`/api/payment-proofs/${payoutId}`,{method:'POST',headers:as?{'x-user':as.id}:{},body:form});
  }
  const sent=(id:string,version=2,reference='OUT-001')=>kit.as(admin).funds.markSent({id,version,method:'bank',provider:'Bank lokal',reference,paidAt,note:'Peman fèt deyò aplikasyon an.'});
  return {owner,admin,member,other,team,cleanup,campaign,claim,incoming,contribution,reserve,get,balance,app,upload,sent,services,paidAt};
}
describe('contributions and manual payouts',()=>{
  it('tracks contributions privately, normalizes references and makes retries idempotent',async()=>{
    const s=await setup();const results=await Promise.all([s.contribution(),s.contribution()]);expect(results[0]).toEqual(results[1]);
    expect(await kit.db.select().from(fundContributions)).toHaveLength(1);
    expect((await s.balance()).availableMinor).toBe(150000);expect(JSON.stringify(await s.balance())).not.toContain('Donatè prive');
    await expect(s.contribution({clientId:'other-record',reference:'in - 001'})).rejects.toThrow('fund_duplicate_reference');
    await expect(s.contribution({amountMinor:1})).rejects.toThrow('fund_changed');
    await expect(kit.as(s.owner).funds.recordContribution(s.incoming)).rejects.toThrow('Admin only');
    await expect(kit.as(s.owner).funds.contributions({campaignId:s.campaign.id,accountId:s.owner.id})).rejects.toThrow('Admin only');
    expect((await kit.as(s.admin).funds.contributions({campaignId:s.campaign.id,accountId:s.admin.id})).items[0]?.donorName).toBe('Donatè prive');
    await expect(s.contribution({clientId:'future-record',receivedAt:Date.now()+86400000})).rejects.toThrow('fund_date_invalid');
  });
  it('isolates operating contributions and requires approved, funded recipient allocations',async()=>{
    const s=await setup();await kit.as(s.admin).funds.recordContribution({...s.incoming,campaignId:null});
    expect((await s.balance()).availableMinor).toBe(0);
    expect((await kit.as(s.admin).funds.account({campaignId:null,accountId:s.admin.id})).availableMinor).toBe(150000);
    await expect(kit.as(s.owner).funds.account({campaignId:null,accountId:s.owner.id})).rejects.toThrow('Admin only');
    await expect(s.reserve()).rejects.toThrow('fund_insufficient');
    await s.contribution({clientId:'campaign-deposit',reference:'IN-002'});
    await expect(s.reserve({recipientId:s.other.id})).rejects.toThrow('fund_insufficient');
    await expect(s.reserve({amountMinor:150001})).rejects.toThrow('fund_insufficient');
    await expect(kit.as(s.admin).funds.reservePayout({claimId:s.claim.id,recipientId:s.admin.id,amountMinor:1,clientId:'self-payment',note:'Do not allow self payment'})).rejects.toThrow('fund_self_payout');
    await kit.db.update(campaignClaims).set({status:'rejected'}).where(eq(campaignClaims.id,s.claim.id));
    await expect(s.reserve()).rejects.toThrow('fund_insufficient');
  });
  it('reserves atomically under races against both available funds and remaining recipient caps',async()=>{
    const s=await setup();await s.contribution({amountMinor:100000});
    const race=await Promise.allSettled([s.reserve({clientId:'race-one',amountMinor:80000}),s.reserve({clientId:'race-two',amountMinor:80000})]);
    expect(race.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect((await s.balance()).availableMinor).toBe(20000);
    const first=(race.find(r=>r.status==='fulfilled') as PromiseFulfilledResult<{id:string}>).value;
    await kit.as(s.admin).funds.cancelPayout({...first,version:1,note:'Anile rezèvasyon tès sa a.'});
    await s.contribution({clientId:'extra-deposit',reference:'IN-002',amountMinor:300000});
    const cap=await Promise.allSettled([s.reserve({clientId:'cap-first',amountMinor:100000}),s.reserve({clientId:'cap-second',amountMinor:100000})]);
    expect(cap.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    expect((await kit.as(s.admin).funds.forClaim({claimId:s.claim.id,accountId:s.admin.id})).allocations[0]?.remainingMinor).toBe(50000);
  });
  it('records partial payments with proof, recipient confirmation and disputes without releasing spent money',async()=>{
    const s=await setup();await s.contribution();const p=await s.reserve();
    expect((await s.balance())).toMatchObject({reservedMinor:60000,paidMinor:0,availableMinor:90000});
    await expect(s.sent(p.id,1)).rejects.toThrow('fund_proof_required');
    expect((await s.upload(p.id,1)).status).toBe(200);await s.sent(p.id);expect(await s.sent(p.id)).toEqual(p);
    expect((await s.balance())).toMatchObject({reservedMinor:0,paidMinor:60000,confirmedMinor:0,availableMinor:90000});
    await expect(kit.as(s.admin).funds.respond({...p,version:3,decision:'confirmed'})).rejects.toThrow('fund_recipient_only');
    await kit.as(s.owner).funds.respond({...p,version:3,decision:'confirmed'});
    expect((await s.balance()).confirmedMinor).toBe(60000);
    await kit.as(s.owner).funds.respond({...p,version:4,decision:'disputed',note:'Montan an pa rive nèt nan men mwen.'});
    expect((await s.balance())).toMatchObject({paidMinor:60000,confirmedMinor:0,disputedMinor:60000,availableMinor:90000});
    await kit.as(s.admin).funds.addNote({...p,version:5,note:'N ap verifye ak benefisyè a.'});
    await kit.as(s.owner).funds.respond({...p,version:6,decision:'confirmed',note:'Kounye a mwen resevwa montan an nèt.'});
    expect((await s.get(p.id,s.owner)).history.map(h=>h.action)).toEqual(['reserved','proof_added','sent','confirmed','disputed','note','confirmed']);
    await expect(kit.as(s.admin).funds.cancelPayout({...p,version:7,note:'Cannot erase a sent payment.'})).rejects.toThrow('fund_changed');
    expect((await kit.as(s.owner).funds.mine({accountId:s.owner.id})).items.map(r=>r.id)).toEqual([p.id]);
    expect((await kit.as(s.member).funds.mine({accountId:s.member.id})).items).toEqual([]);
  });
  it('reverses only unused contribution records, preserves history and keeps cancellation separate from refunds',async()=>{
    const s=await setup();const c=await s.contribution();const p=await s.reserve();
    await expect(kit.as(s.admin).funds.reverseContribution({...c,version:1,note:'Correct a mistaken deposit.'})).rejects.toThrow('fund_reversal_unavailable');
    await kit.as(s.admin).funds.cancelPayout({...p,version:1,note:'Anile anvan nou voye lajan.'});
    await kit.as(s.admin).funds.reverseContribution({...c,version:1,note:'Montan sa a te mal anrejistre.'});
    expect((await s.balance()).availableMinor).toBe(0);
    expect(await s.contribution()).toEqual(c);expect((await s.balance()).availableMinor).toBe(0);
    const replacement=await s.contribution({clientId:'corrected-deposit',amountMinor:100000});expect(replacement.id).not.toBe(c.id);
    expect((await s.balance()).receivedMinor).toBe(100000);
    const old=(await kit.db.select().from(fundContributions).where(eq(fundContributions.id,c.id)))[0]!;expect(old.history.map(h=>h.action)).toEqual(['recorded','reversed']);
  });
  it('deduplicates reservations and payment references without overwriting immutable amounts or audit history',async()=>{
    const s=await setup();await s.contribution();const both=await Promise.all([s.reserve(),s.reserve()]);expect(both[0]).toEqual(both[1]);
    await expect(s.reserve({amountMinor:70000})).rejects.toThrow('fund_changed');const p=both[0]!;
    await expect(kit.as(s.admin).funds.addNote({...p,version:5,note:'A guessed future revision.'})).rejects.toThrow('fund_changed');
    await s.upload(p.id,1,s.admin,1);await s.sent(p.id);
    const second=await s.reserve({clientId:'payout-two',recipientId:s.member.id,amountMinor:40000});await s.upload(second.id,1,s.admin,2);
    await expect(s.sent(second.id,2,'out - 001')).rejects.toThrow('fund_duplicate_reference');
    expect((await s.get(second.id)).status).toBe('draft');expect((await s.balance())).toMatchObject({paidMinor:60000,reservedMinor:40000,availableMinor:50000});
    await expect(s.sent(second.id,2,'IN-001')).rejects.toThrow('fund_changed');
  });
  it('keeps payment proofs private to admins and the recipient, rejecting reused proof and untrusted origins',async()=>{
    const s=await setup();await s.contribution();const p=await s.reserve();
    expect((await s.upload(p.id,1,null)).status).toBe(401);expect((await s.upload(p.id,1,s.owner)).status).toBe(403);
    const uploaded=await s.upload(p.id,1);const f=await uploaded.json() as {id:string};expect(uploaded.status).toBe(200);
    expect((await s.upload(p.id,1)).status).toBe(200);expect((await s.get(p.id)).version).toBe(2);
    expect((await s.app.request(`/api/payment-proofs/file/${f.id}`)).status).toBe(401);
    expect((await s.app.request(`/api/payment-proofs/file/${f.id}`,{headers:{'x-user':s.other.id}})).status).toBe(404);
    expect((await s.app.request(`/api/payment-proofs/file/${f.id}`,{headers:{'x-user':s.owner.id,Origin:'https://untrusted.test'}})).status).toBe(403);
    const image=await s.app.request(`/api/payment-proofs/file/${f.id}`,{headers:{'x-user':s.owner.id}});expect(image.status).toBe(200);expect(image.headers.get('cache-control')).toBe('private, no-store');
    expect((await s.app.request(`/media/payment-proofs/${f.id}.jpg`)).status).toBe(404);
    await expect(s.get(p.id,s.member)).rejects.toThrow('not_found');
    const second=await s.reserve({clientId:'payout-two',recipientId:s.member.id,amountMinor:40000});expect((await s.upload(second.id,1)).status).toBe(409);
    await kit.as(s.admin).funds.cancelPayout({...p,version:2,note:'Correct a draft before paying.'});
    expect((await s.upload(second.id,1)).status).toBe(200);
    expect(JSON.stringify(await s.get(second.id))).not.toContain('payment-proofs/');
  });
  it('serializes duplicate proof uploads and refuses recipient responses before payment is recorded',async()=>{
    const s=await setup();await s.contribution();const p=await s.reserve();
    await expect(kit.as(s.owner).funds.respond({...p,version:1,decision:'confirmed'})).rejects.toThrow('fund_changed');
    const uploads=await Promise.all([s.upload(p.id,1),s.upload(p.id,1)]);expect(uploads.map(r=>r.status)).toEqual([200,200]);
    expect(await kit.db.select().from(paymentProofs)).toHaveLength(1);expect((await s.get(p.id)).version).toBe(2);
    await expect(kit.as(s.member).funds.getPayout({...p,accountId:s.owner.id})).rejects.toThrow('forbidden');
    await expect(kit.as(null).funds.mine({accountId:s.owner.id})).rejects.toThrow('Sign in required');
    expect(await kit.db.select().from(manualPayouts)).toHaveLength(1);
  });
  it('serializes contribution reversals against reservations and duplicate outgoing references',async()=>{
    const s=await setup();const contribution=await s.contribution();
    const result=await Promise.allSettled([kit.as(s.admin).funds.reverseContribution({...contribution,version:1,note:'Correction racing a reservation.'}),s.reserve()]);
    expect(result.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    const balance=await s.balance();expect(balance.availableMinor).toBeGreaterThanOrEqual(0);
    expect(balance.receivedMinor-balance.reservedMinor-balance.paidMinor).toBe(balance.availableMinor);
    if(result[1]?.status==='fulfilled') await kit.as(s.admin).funds.cancelPayout({...result[1].value as {id:string},version:1,note:'Cancel the test reservation.'});
    if(result[0]?.status==='fulfilled') await s.contribution({clientId:'replacement-deposit',reference:'IN-002'});
    const first=await s.reserve({clientId:'outgoing-first'}),second=await s.reserve({clientId:'outgoing-second',recipientId:s.member.id,amountMinor:40000});
    await s.upload(first.id,1,s.admin,20);await s.upload(second.id,1,s.admin,21);
    const race=await Promise.allSettled([s.sent(first.id),s.sent(second.id)]);expect(race.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    expect((await s.balance()).availableMinor).toBe(50000);
  });
});

describe('campaign, claim and payout notifications',()=>{
  it('asks admins to review, tells organizers the decision, and asks the recipient to confirm a payout',async()=>{
    const s=await setup();await s.contribution();const p=await s.reserve();
    expect((await s.upload(p.id,1)).status).toBe(200);await s.sent(p.id);
    await s.sent(p.id); // An idempotent retry: no second notice.
    await kit.settle();
    const of=(kind:string)=>kit.sent.filter(n=>n.kind===kind);
    expect(of('admin_review_campaign').map(n=>n.recipients)).toEqual([[s.admin.id]]);
    expect(of('campaign_reviewed')).toMatchObject([{recipients:[s.owner.id],path:`/campaigns/${s.campaign.id}`}]);
    expect(of('admin_review_claim').map(n=>n.recipients)).toEqual([[s.admin.id]]);
    expect(of('claim_reviewed')).toMatchObject([{recipients:[s.owner.id],path:`/claims/${s.claim.id}`}]);
    expect(of('fund_payout_sent')).toMatchObject([{recipients:[s.owner.id],path:`/payouts/${p.id}`}]);
    // Nothing about money is written on a lock screen.
    expect(JSON.stringify(kit.sent)).not.toMatch(/OUT-001|60000|Bank lokal/);
  });
});
