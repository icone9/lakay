import { manualPayouts, paymentProofs } from "@lakay/db";
import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { nanoid } from "nanoid";
import { createContext, type Services } from "./lib/context";
import { fundHistory, loadPayout } from "./services/funds";

/** Shares private RECEIPTS storage, never the public PHOTOS bucket. */
export function paymentProofRoutes(getServices:()=>Services) {
  const app=new Hono();
  app.use('*',async(c,next)=>{
    c.header('Cache-Control','private, no-store');c.header('Vary','Cookie, Origin');c.header('X-Content-Type-Options','nosniff');
    const config=getServices().config,origin=c.req.header('Origin');
    const allowed=[config.APP_URL,config.WEB_APP_URL].filter((s):s is string=>Boolean(s)).map(s=>new URL(s).origin);
    if(origin&&!allowed.includes(origin)) return c.json({error:'forbidden'},403);
    await next();
  });
  app.post('/:payoutId',bodyLimit({maxSize:5*1024*1024,onError:c=>c.json({error:'file_too_large'},413)}),async c=>{
    const s=getServices(),user=await createContext(s,c.req.raw.headers).getUser();
    if(!user) return c.json({error:'unauthorized'},401);
    if(user.banned||user.role!=='admin') return c.json({error:'forbidden'},403);
    const p=await loadPayout(s.db,c.req.param('payoutId')).catch(()=>null);if(!p)return c.json({error:'not_found'},404);
    if(p.recipientId===user.id)return c.json({error:'fund_self_payout'},403);
    if(!s.receiptStorage)return c.json({error:'receipt_storage_unavailable'},503);
    const form=await c.req.formData().catch(()=>null),file=form?.get('file'),version=Number(form?.get('version'));
    if(!(file instanceof File))return c.json({error:'file_missing'},400);
    if(file.type!=='image/jpeg')return c.json({error:'file_type'},400);
    if(file.size>4*1024*1024)return c.json({error:'file_too_large'},413);
    const bytes=await file.arrayBuffer(),view=new Uint8Array(bytes);
    if(view.length<4||view[0]!==255||view[1]!==216||view[2]!==255)return c.json({error:'file_type'},400);
    const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');
    const existing=await s.db.get<{id:string;payout_id:string}>(sql`SELECT f.id,f.payout_id FROM payment_proofs f JOIN manual_payouts p ON p.id=f.payout_id WHERE f.sha256=${hash} AND p.status!='cancelled' LIMIT 1`);
    if(existing)return existing.payout_id===p.id?c.json({id:existing.id}):c.json({error:'fund_proof_reused'},409);
    if(!Number.isInteger(version)||p.version!==version||p.status!=='draft')return c.json({error:'fund_changed'},409);
    const count=await s.db.get<{n:number}>(sql`SELECT COUNT(*) AS n FROM payment_proofs WHERE payout_id=${p.id}`);
    if((count?.n??0)>=3)return c.json({error:'fund_proof_limit'},409);
    const proofId=nanoid(),key=`payment-proofs/${proofId}.jpg`;
    await s.receiptStorage.put(key,bytes,'image/jpeg');
    const result=await s.db.$client.batch([
      s.db.$client.prepare(`INSERT INTO payment_proofs (id,payout_id,uploaded_by,key,sha256)
        SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM manual_payouts WHERE id=? AND version=? AND status='draft' AND recipient_id!=?)
        AND (SELECT COUNT(*) FROM payment_proofs WHERE payout_id=?)<3
        AND NOT EXISTS (SELECT 1 FROM payment_proofs f JOIN manual_payouts p ON p.id=f.payout_id WHERE f.sha256=? AND p.status!='cancelled') RETURNING id`)
        .bind(proofId,p.id,user.id,key,hash,p.id,version,user.id,p.id,hash),
      s.db.$client.prepare(`UPDATE manual_payouts SET version=version+1,history=? WHERE id=? AND version=? AND EXISTS (SELECT 1 FROM payment_proofs WHERE id=?)`)
        .bind(JSON.stringify([...p.history,fundHistory(version+1,user.id,'proof_added',proofId)]),p.id,version,proofId),
    ]);
    if(!result[0]?.results.length) {
      const winner=await s.db.get<{id:string;payout_id:string}>(sql`SELECT f.id,f.payout_id FROM payment_proofs f JOIN manual_payouts p ON p.id=f.payout_id WHERE f.sha256=${hash} AND p.status!='cancelled' LIMIT 1`);
      return winner?.payout_id===p.id?c.json({id:winner.id}):c.json({error:'fund_changed'},409);
    }
    return c.json({id:proofId});
  });
  app.get('/file/:id',async c=>{
    const s=getServices(),user=await createContext(s,c.req.raw.headers).getUser();
    if(!user)return c.json({error:'unauthorized'},401);if(user.banned)return c.json({error:'forbidden'},403);
    const [f]=await s.db.select().from(paymentProofs).where(eq(paymentProofs.id,c.req.param('id')));if(!f)return c.json({error:'not_found'},404);
    const [p]=await s.db.select().from(manualPayouts).where(eq(manualPayouts.id,f.payoutId));
    if(!p||(user.role!=='admin'&&p.recipientId!==user.id))return c.json({error:'not_found'},404);
    const object=await s.receiptStorage?.get(f.key);if(!object)return c.json({error:'not_found'},404);
    return new Response(object.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','Vary':'Cookie, Origin','X-Content-Type-Options':'nosniff'}});
  });
  return app;
}
