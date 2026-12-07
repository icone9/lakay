import { companyDocuments as docs, companyPayments, companyPayouts, companyPickups } from '@lakay/db';
import { eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { nanoid } from 'nanoid';
import { createContext, type Services, type SessionUser } from './lib/context';
import { billingEvent, documentActive, loadCompanyPayout, loadPayment, loadPickup } from './services/company-billing';
async function access(s:Services,user:SessionUser,kind:string,id:string,write:boolean) {
  if(kind==='payment') {const {payment:p,i,p:company}=await loadPayment(s.db,id);if(user.id===company.ownerId||(user.id!==i.customerId&&user.role!=='admin'))throw Error('forbidden');return {row:p,table:companyPayments,writable:p.status==='reported',limit:3};}
  if(kind==='payout') {const p=await loadCompanyPayout(s.db,id);if(write?(user.role!=='admin'||user.id===p.recipientId):(user.role!=='admin'&&user.id!==p.recipientId))throw Error('forbidden');return {row:p,table:companyPayouts,writable:p.status==='approved',limit:3};}
  if(kind==='pickup') {const {job:p,i,p:company}=await loadPickup(s.db,id);if(write?user.id!==company.ownerId:(user.id!==company.ownerId&&user.id!==i.customerId&&user.role!=='admin'))throw Error('forbidden');return {row:p,table:companyPickups,writable:p.status==='scheduled'&&Date.now()>=p.startsAt.getTime()-12*3600000&&Date.now()<=p.endsAt.getTime()+48*3600000,limit:3};}
  throw Error('not_found');
}
export function companyDocumentRoutes(getServices:()=>Services) {
  const app=new Hono();
  app.use('*',async(c,next)=>{c.header('Cache-Control','private, no-store');c.header('Vary','Cookie, Origin');c.header('X-Content-Type-Options','nosniff');
    const s=getServices(),origin=c.req.header('Origin'),allowed=[s.config.APP_URL,s.config.WEB_APP_URL].filter((v):v is string=>!!v).map(v=>new URL(v).origin);
    if(origin&&!allowed.includes(origin))return c.json({error:'forbidden'},403);await next();});
  app.post('/:kind/:targetId',bodyLimit({maxSize:5*1024*1024,onError:c=>c.json({error:'file_too_large'},413)}),async c=>{
    const s=getServices(),user=await createContext(s,c.req.raw.headers).getUser();if(!user)return c.json({error:'unauthorized'},401);if(user.banned)return c.json({error:'forbidden'},403);
    const kind=c.req.param('kind'),targetId=c.req.param('targetId');const entry=await access(s,user,kind,targetId,true).catch(()=>null);if(!entry)return c.json({error:'not_found'},404);
    if(!s.receiptStorage)return c.json({error:'receipt_storage_unavailable'},503);
    const form=await c.req.formData().catch(()=>null),file=form?.get('file'),version=Number(form?.get('version'));
    if(!(file instanceof File))return c.json({error:'file_missing'},400);if(file.type!=='image/jpeg')return c.json({error:'file_type'},400);if(file.size>4*1024*1024)return c.json({error:'file_too_large'},413);
    const bytes=await file.arrayBuffer(),view=new Uint8Array(bytes);if(view.length<4||view[0]!==255||view[1]!==216||view[2]!==255)return c.json({error:'file_type'},400);
    const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');
    const existing=await s.db.get<{id:string;kind:string;target_id:string}>(sql`SELECT d.id,d.kind,d.target_id FROM company_documents d WHERE d.sha256=${hash} AND ${documentActive} LIMIT 1`);
    if(existing)return existing.kind===kind&&existing.target_id===targetId?c.json({id:existing.id}):c.json({error:'billing_duplicate'},409);
    if(!entry.writable||entry.row.version!==version)return c.json({error:'billing_changed'},409);
    const proofId=nanoid(),key=`company-service/${kind}/${proofId}.jpg`;
    await s.receiptStorage.put(key,bytes,'image/jpeg');
    // Both writes commit together; proof insertion advances the target revision.
    const table=kind==='payment'?'company_payments':kind==='payout'?'company_payouts':'company_pickups';
    const state=kind==='payment'?'reported':kind==='payout'?'approved':'scheduled';
    try {await s.db.$client.batch([
      s.db.$client.prepare(`INSERT INTO company_documents(id,kind,target_id,uploaded_by,key,sha256,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM ${table} WHERE id=? AND version=? AND status=?)`).bind(proofId,kind,targetId,user.id,key,hash,Date.now(),targetId,version,state),
      s.db.$client.prepare(`UPDATE ${table} SET version=version+1,history=? WHERE id=? AND version=? AND EXISTS(SELECT 1 FROM company_documents WHERE id=?)`).bind(JSON.stringify([...entry.row.history,billingEvent(version+1,user.id,'proof_added',proofId)]),targetId,version,proofId),
    ]);}catch {const winner=await s.db.get<{id:string;kind:string;target_id:string}>(sql`SELECT d.id,d.kind,d.target_id FROM company_documents d WHERE d.sha256=${hash} AND ${documentActive} LIMIT 1`);if(winner?.kind===kind&&winner.target_id===targetId)return c.json({id:winner.id});return c.json({error:'billing_duplicate'},409);}
    const [saved]=await s.db.select({id:docs.id}).from(docs).where(eq(docs.id,proofId));if(!saved)return c.json({error:'billing_changed'},409);return c.json(saved);
  });
  app.get('/file/:id',async c=>{
    const s=getServices(),user=await createContext(s,c.req.raw.headers).getUser();if(!user)return c.json({error:'unauthorized'},401);if(user.banned)return c.json({error:'forbidden'},403);
    const [f]=await s.db.select().from(docs).where(eq(docs.id,c.req.param('id')));if(!f||!await access(s,user,f.kind,f.targetId,false).catch(()=>null))return c.json({error:'not_found'},404);
    const object=await s.receiptStorage?.get(f.key);if(!object)return c.json({error:'not_found'},404);
    return new Response(object.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','Vary':'Cookie, Origin','X-Content-Type-Options':'nosniff'}});
  });return app;
}
