import { campaignClaims, claimReceipts, cleanupCampaigns, cleanupParticipants, cleanups, teamMembers, type ClaimAllocation } from "@lakay/db";
import { eq, and } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app";
import type { Services, SessionUser } from "./lib/context";
import { testKit, type TestKit } from "./test-kit";
let kit: TestKit;
beforeEach(async()=>{kit=await testKit();});
const coords={lat:18.5446,lng:-72.3029};
async function setup() {
  const owner=await kit.makeUser('owner'); const admin=await kit.makeUser('admin','admin'); const other=await kit.makeUser('other');
  const team=await kit.as(owner).teams.create({name:'Ekip Delmas',communityId:'delmas',clientId:'claim-team'});
  const cleanup=await kit.as(owner).cleanups.create({...coords,title:'Netwaye mache a',teamId:team.id,startsAt:Date.now()+60000});
  const campaign=await kit.as(owner).campaigns.create({cleanupId:cleanup.id,title:'Kanpay tès',description:'Depans ak peman pou travay verifye.',completionCriteria:'Foto anvan/apre ak prèv jete fatra yo.',budget:[
    {category:'expense',label:'Sak ak transpò',amountMinor:100000,recipient:'Founisè lokal'},
    {category:'compensation',label:'Travay ekip la',amountMinor:200000,recipient:'Ekip la'},
  ]});
  await kit.as(owner).campaigns.submit({...campaign,version:1});
  await kit.as(admin).campaigns.review({...campaign,version:2,decision:'approved',note:'Plan an rezonab.'});
  const accounts=[owner,admin,other]; const memory=new Map<string,ArrayBuffer>();
  const services={db:kit.db,config:{NODE_ENV:'test',APP_URL:'http://t',AUTH_SECRET:'x'},
    auth:{api:{getSession:async({headers}:{headers:Headers})=>{const user=accounts.find(u=>u.id===headers.get('x-user'));return user?{user}:null;}}},
    storage:{put:async()=>{},get:async()=>({body:new Uint8Array([1]).buffer,contentType:'image/jpeg'})},
    receiptStorage:{put:async(key:string,body:ArrayBuffer)=>{memory.set(key,body);},get:async(key:string)=>memory.has(key)?{body:memory.get(key)!,contentType:'image/jpeg'}:null},
  } as unknown as Services;
  const app=createApp(()=>services);
  const allocations:ClaimAllocation[]=[{userId:owner.id,kind:'individual',amountMinor:80000}];
  const draft=async(index=0,values=allocations)=>kit.as(owner).claims.create({campaignId:campaign.id,budgetIndex:index,description:'Depans pou sak ak transpò pou netwayaj la.',allocations:values});
  const get=(id:string,user=owner)=>kit.as(user).claims.get({id,accountId:user.id});
  async function verify() {
    await kit.as(owner).cleanups.start({...cleanup,...coords,photoId:await kit.makePhoto(owner.id)});
    await kit.as(owner).cleanups.submit({...cleanup,...coords,photoId:await kit.makePhoto(owner.id),bagsCollected:4,disposal:'truck'});
    await kit.as(admin).cleanups.adminVerify(cleanup);
  }
  async function upload(id:string,version:number,who:SessionUser|null=owner,salt=1) {
    const form=new FormData();form.append('version',String(version));form.append('file',new File([new Uint8Array([255,216,255,salt,255,217])],'receipt.jpg',{type:'image/jpeg'}));
    return app.request(`/api/receipts/${id}`,{method:'POST',headers:who?{'x-user':who.id}:{},body:form});
  }
  return {owner,admin,other,team,cleanup,campaign,draft,get,verify,app,services,upload,allocations,memory,accounts};
}
describe('private claims and independent approval',()=>{
  it('creates one claim per budget line, validates amounts, recipients and private account access',async()=>{
    const s=await setup();const claim=await s.draft();expect(await s.draft()).toEqual(claim);
    expect(await kit.db.select().from(campaignClaims)).toHaveLength(1);
    const create=(allocations:ClaimAllocation[])=>kit.as(s.owner).claims.create({campaignId:s.campaign.id,budgetIndex:1,description:'Peye travay verifye ekip la.',allocations});
    await expect(create([{...s.allocations[0]!,amountMinor:200001}])).rejects.toThrow('claim_over_budget');
    await expect(create([...s.allocations,...s.allocations])).rejects.toThrow('claim_duplicate_recipient');
    await expect(create([{...s.allocations[0]!,userId:s.other.id}])).rejects.toThrow('claim_recipient_invalid');
    await expect(s.get(claim.id,s.other)).rejects.toThrow('not_found');
    await expect(kit.as(null).claims.get({...claim,accountId:s.owner.id})).rejects.toThrow('Sign in required');
    await expect(kit.as(s.owner).claims.get({...claim,accountId:s.other.id})).rejects.toThrow('forbidden');
    expect(await kit.as(s.other).claims.forCampaign({campaignId:s.campaign.id,accountId:s.other.id})).toEqual([]);
    expect((await kit.as(s.owner).claims.candidates({campaignId:s.campaign.id,accountId:s.owner.id})).map(u=>u.id)).toEqual([s.owner.id]);
    expect((await kit.as(s.owner).claims.mine({accountId:s.owner.id})).items.map(c=>c.id)).toEqual([claim.id]);
    expect((await kit.as(s.other).claims.mine({accountId:s.other.id})).items).toEqual([]);
    expect((await s.get(claim.id)).paymentsEnabled).toBe(false);
  });
  it('requires receipts and verified cleanup proof, approves reduced amounts without moving money',async()=>{
    const s=await setup();const claim=await s.draft();
    await expect(kit.as(s.owner).claims.submit({...claim,version:1})).rejects.toThrow('claim_receipt_required');
    expect((await s.upload(claim.id,1)).status).toBe(200);
    await expect(kit.as(s.owner).claims.submit({...claim,version:2})).rejects.toThrow('claim_evidence_required');
    await s.verify();await kit.as(s.owner).claims.submit({...claim,version:2});
    const detail=await s.get(claim.id,s.admin);expect(detail.cleanup?.beforeUrl).toContain('/media/');expect(detail.cleanup?.afterUrl).toContain('/media/');expect(detail.evidenceReady).toBe(true);
    await expect(kit.as(s.admin).claims.review({...claim,version:3,decision:'approved',note:'Montan verifye.',amounts:[{userId:s.owner.id,amountMinor:80001}]})).rejects.toThrow('claim_approval_invalid');
    await kit.as(s.admin).claims.review({...claim,version:3,decision:'approved',note:'Resi a montre yon pi piti montan.',amounts:[{userId:s.owner.id,amountMinor:60000}]});
    const approved=await s.get(claim.id);expect(approved.approvedMinor).toBe(60000);expect(approved.requestedMinor).toBe(80000);expect(approved.approvedAllocations[0]?.amountMinor).toBe(60000);expect(approved.status).toBe('approved');
    expect(approved.history.map(h=>h.action)).toEqual(['created','receipt_added','submitted','approved']);
    await expect(kit.as(s.owner).claims.update({...claim,version:4,description:'Changed request after approval.',allocations:s.allocations})).rejects.toThrow('claim_locked');
    expect((await kit.as(s.admin).claims.reviewQueue({accountId:s.admin.id})).items).toHaveLength(0);
  });
  it('keeps receipt bytes private, deduplicates retries and rejects cross-claim reuse and bad files',async()=>{
    const s=await setup();const claim=await s.draft();
    expect((await s.upload(claim.id,1,null)).status).toBe(401);expect((await s.upload(claim.id,1,s.other)).status).toBe(403);
    const response=await s.upload(claim.id,1);const receipt=await response.json() as {id:string};expect(response.status).toBe(200);
    expect((await s.upload(claim.id,1)).status).toBe(200);expect((await s.get(claim.id)).version).toBe(2);
    expect((await s.app.request(`/api/receipts/${receipt.id}`,{headers:{'x-user':s.owner.id,Origin:'https://untrusted.test'}})).status).toBe(403);
    expect((await s.app.request(`/api/receipts/${receipt.id}`)).status).toBe(401);
    expect((await s.app.request(`/api/receipts/${receipt.id}`,{headers:{'x-user':s.other.id}})).status).toBe(404);
    const own=await s.app.request(`/api/receipts/${receipt.id}`,{headers:{'x-user':s.owner.id}});expect(own.status).toBe(200);expect(own.headers.get('cache-control')).toBe('private, no-store');expect(new Uint8Array(await own.arrayBuffer())[0]).toBe(255);
    expect((await s.app.request(`/api/receipts/${receipt.id}`,{headers:{'x-user':s.admin.id}})).status).toBe(200);
    expect((await s.app.request(`/media/receipts/${receipt.id}.jpg`)).status).toBe(404);
    const second=await s.draft(1);expect((await s.upload(second.id,1)).status).toBe(409);
    const bad=new FormData();bad.append('version','2');bad.append('file',new File(['not a jpeg'],'x.jpg',{type:'image/jpeg'}));
    expect((await s.app.request(`/api/receipts/${claim.id}`,{method:'POST',headers:{'x-user':s.owner.id},body:bad})).status).toBe(400);
    const oversized=new FormData();oversized.append('version','2');oversized.append('file',new File([new Uint8Array(4*1024*1024+1)],'x.jpg',{type:'image/jpeg'}));
    expect((await s.app.request(`/api/receipts/${claim.id}`,{method:'POST',headers:{'x-user':s.owner.id},body:oversized})).status).toBe(413);
    expect(JSON.stringify(await s.get(claim.id))).not.toContain('receipts/');
    s.services.receiptStorage=undefined;expect((await s.upload(claim.id,2,s.owner,3)).status).toBe(503);
  });
  it('requires confirmed attendance for individual compensation and allows named team representatives',async()=>{
    const s=await setup();await kit.as(s.other).teams.join(s.team);await s.verify();
    const claim=await s.draft(1,[{userId:s.other.id,kind:'individual',amountMinor:100000}]);
    await expect(kit.as(s.owner).claims.submit({...claim,version:1})).rejects.toThrow('claim_changed');
    await kit.as(s.owner).claims.update({...claim,version:1,description:'Peman bay reprezantan ekip la.',allocations:[{userId:s.other.id,kind:'team',amountMinor:100000}]});
    await kit.as(s.owner).claims.submit({...claim,version:2});
    expect((await s.get(claim.id,s.other)).requestedMinor).toBe(100000);
    await kit.as(s.admin).claims.review({...claim,version:3,decision:'approved',note:'Travay ekip la verifye.'});
    expect((await s.get(claim.id)).approvedMinor).toBe(100000);
  });
  it('blocks affiliated reviewers, recipients and previous editors even after leaving the team',async()=>{
    const s=await setup();await s.verify();
    const former=await kit.makeUser('former','admin');s.accounts.push(former);await kit.as(former).teams.join(s.team);
    await kit.db.update(teamMembers).set({role:'organizer'}).where(and(eq(teamMembers.teamId,s.team.id),eq(teamMembers.userId,former.id)));
    const claim=await s.draft(1);
    await kit.as(former).claims.update({...claim,version:1,description:'Peman pou travay verifye ekip la.',allocations:s.allocations});
    await kit.as(s.owner).claims.submit({...claim,version:2});await kit.as(former).teams.leave(s.team);
    await expect(kit.as(former).claims.review({...claim,version:3,decision:'approved',note:'Cannot approve my edit.'})).rejects.toThrow('claim_own_review');
    await kit.as(s.admin).teams.join(s.team);
    await expect(kit.as(s.admin).claims.review({...claim,version:3,decision:'approved',note:'Cannot review my team.'})).rejects.toThrow('claim_own_review');
    await expect(kit.as(s.owner).claims.reviewQueue({accountId:s.owner.id})).rejects.toThrow('Admin only');
  });
  it('records corrections and snapshots, handles concurrent decisions and stale submissions',async()=>{
    const s=await setup();const claim=await s.draft(1);await s.verify();await kit.as(s.owner).claims.submit({...claim,version:1});
    await kit.as(s.admin).claims.review({...claim,version:2,decision:'rejected',note:'Presize travay ak montan yo.'});
    await kit.as(s.owner).claims.update({...claim,version:3,description:'Travay presize ak yon montan korije.',allocations:[{...s.allocations[0]!,amountMinor:70000}]});
    await expect(kit.as(s.owner).claims.submit({...claim,version:3})).rejects.toThrow('claim_changed');
    await kit.as(s.owner).claims.submit({...claim,version:4});
    const result=await Promise.allSettled(['approved','rejected'].map(decision=>kit.as(s.admin).claims.review({...claim,version:5,decision:decision as 'approved'|'rejected',note:'Final independent review.'})));
    expect(result.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    const c=await s.get(claim.id);expect(c.history).toHaveLength(6);expect(c.history[0]?.allocations?.[0]?.amountMinor).toBe(80000);expect(c.history[3]?.allocations?.[0]?.amountMinor).toBe(70000);
  });
  it('rechecks withdrawn campaigns, proof and recipient eligibility before approval',async()=>{
    const s=await setup();const claim=await s.draft(1);await s.verify();await kit.as(s.owner).claims.submit({...claim,version:1});
    await kit.db.update(cleanups).set({status:'rejected'}).where(eq(cleanups.id,s.cleanup.id));
    await expect(kit.as(s.admin).claims.review({...claim,version:2,decision:'approved',note:'Evidence no longer valid.'})).rejects.toThrow('claim_changed');
    await kit.db.update(cleanups).set({status:'verified'}).where(eq(cleanups.id,s.cleanup.id));
    await kit.as(s.owner).campaigns.withdraw({...s.campaign,version:3,note:'Kanpay sa a retire.'});
    await expect(kit.as(s.admin).claims.review({...claim,version:2,decision:'approved',note:'Campaign is withdrawn.'})).rejects.toThrow('claim_changed');
    await kit.as(s.admin).claims.review({...claim,version:2,decision:'rejected',note:'Kanpay la pa apwouve ankò.'});
    expect((await s.get(claim.id)).status).toBe('rejected');
  });
  it('serializes receipt uploads with claim revisions and locks attachments after submission',async()=>{
    const s=await setup();const claim=await s.draft();await s.verify();
    const duplicate=await Promise.all([s.upload(claim.id,1,s.owner,10),s.upload(claim.id,1,s.owner,10)]);
    expect(duplicate.map(r=>r.status)).toEqual([200,200]);expect((await s.get(claim.id)).version).toBe(2);
    const competing=await Promise.all([s.upload(claim.id,2,s.owner,11),s.upload(claim.id,2,s.owner,12)]);
    expect(competing.map(r=>r.status).sort()).toEqual([200,409]);
    expect((await s.get(claim.id)).receipts).toHaveLength(2);
    await kit.as(s.owner).claims.submit({...claim,version:3});
    expect((await s.upload(claim.id,4,s.owner,13)).status).toBe(409);
    expect((await s.get(claim.id)).history.map(h=>h.version)).toEqual([1,2,3,4]);
  });
});
