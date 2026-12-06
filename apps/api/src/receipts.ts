import { claimReceipts } from "@lakay/db";
import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { nanoid } from "nanoid";
import { createContext, type Services } from "./lib/context";
import { canReadClaim, claimHistory, claimOrganizerGuard, loadClaim } from "./services/claims";

/** Private authenticated receipt bytes. No CDN URL or object key is exposed. */
export function receiptRoutes(getServices: () => Services) {
  const app = new Hono();
  app.use('*', async(c,next)=> {
    c.header('Cache-Control','private, no-store'); c.header('Vary','Cookie, Origin'); c.header('X-Content-Type-Options','nosniff');
    const origin=c.req.header('Origin'); const config=getServices().config;
    const allowed=[config.APP_URL,config.WEB_APP_URL].filter((value):value is string=>Boolean(value)).map(value=>new URL(value).origin);
    if(origin && !allowed.includes(origin)) return c.json({error:'forbidden'},403);
    await next();
  });
  app.post('/:claimId', bodyLimit({ maxSize: 5 * 1024 * 1024, onError: c=>c.json({error:'file_too_large'},413) }), async c => {
    const services=getServices(); const user=await createContext(services,c.req.raw.headers).getUser();
    if(!user) return c.json({error:'unauthorized'},401);
    if(user.banned) return c.json({error:'suspended'},403);
    const loaded=await loadClaim(services.db,c.req.param('claimId')).catch(()=>null);
    if(!loaded) return c.json({error:'not_found'},404);
    const {claim,campaign}=loaded;
    if(!await services.db.get(sql`SELECT 1 WHERE ${claimOrganizerGuard(campaign.teamId,user.id)}`)) return c.json({error:'forbidden'},403);
    if(!services.receiptStorage) return c.json({error:'receipt_storage_unavailable'},503);
    const form=await c.req.formData().catch(()=>null); const file=form?.get('file'); const version=Number(form?.get('version'));
    if(!(file instanceof File)) return c.json({error:'file_missing'},400);
    if(file.type!=='image/jpeg') return c.json({error:'file_type'},400);
    if(file.size>4*1024*1024) return c.json({error:'file_too_large'},413);
    if(!Number.isInteger(version)||version<1) return c.json({error:'claim_changed'},409);
    const bytes=await file.arrayBuffer(); const view=new Uint8Array(bytes);
    if(view.length<4||view[0]!==0xff||view[1]!==0xd8||view[2]!==0xff) return c.json({error:'file_type'},400);
    const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
    const [existing]=await services.db.select().from(claimReceipts).where(eq(claimReceipts.sha256,hash));
    if(existing) return existing.claimId===claim.id ? c.json({id:existing.id}) : c.json({error:'receipt_reused'},409);
    if(!['draft','rejected'].includes(claim.status)||claim.version!==version||campaign.status!=='approved') return c.json({error:'claim_changed'},409);
    const count=await services.db.get<{n:number}>(sql`SELECT COUNT(*) AS n FROM claim_receipts WHERE claim_id=${claim.id}`);
    if((count?.n??0)>=5||claim.history.length>=190) return c.json({error:'receipt_limit'},409);
    const receiptId=nanoid(); const key=`receipts/${receiptId}.jpg`;
    await services.receiptStorage.put(key,bytes,'image/jpeg');
    const history=JSON.stringify([...claim.history,claimHistory(version+1,user.id,'receipt_added',receiptId)]);
    const inserted=await services.db.$client.batch([
      services.db.$client.prepare(`INSERT INTO claim_receipts (id,claim_id,uploaded_by,key,sha256)
        SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM campaign_claims r JOIN cleanup_campaigns c ON c.id=r.campaign_id
          WHERE r.id=? AND r.version=? AND r.status IN ('draft','rejected') AND c.status='approved'
          AND EXISTS (SELECT 1 FROM teams t JOIN team_members m ON m.team_id=t.id WHERE t.id=c.team_id AND m.user_id=? AND m.status='active' AND (t.owner_id=? OR m.role='organizer')))
        AND (SELECT COUNT(*) FROM claim_receipts WHERE claim_id=?)<5 ON CONFLICT(sha256) DO NOTHING RETURNING id`)
        .bind(receiptId,claim.id,user.id,key,hash,claim.id,version,user.id,user.id,claim.id),
      services.db.$client.prepare(`UPDATE campaign_claims SET version=version+1,history=?,updated_at=?
        WHERE id=? AND version=? AND EXISTS (SELECT 1 FROM claim_receipts WHERE id=?)`).bind(history,Date.now(),claim.id,version,receiptId),
    ]);
    if(!inserted[0]?.results.length) {
      const [winner]=await services.db.select().from(claimReceipts).where(eq(claimReceipts.sha256,hash));
      return winner?.claimId===claim.id ? c.json({id:winner.id}) : c.json({error:'claim_changed'},409);
    }
    return c.json({id:receiptId});
  });
  app.get('/:receiptId',async c=>{
    const services=getServices(); const user=await createContext(services,c.req.raw.headers).getUser();
    if(!user) return c.json({error:'unauthorized'},401);
    if(user.banned) return c.json({error:'suspended'},403);
    const [receipt]=await services.db.select().from(claimReceipts).where(eq(claimReceipts.id,c.req.param('receiptId')));
    if(!receipt) return c.json({error:'not_found'},404);
    const loaded=await loadClaim(services.db,receipt.claimId).catch(()=>null);
    if(!loaded||!await canReadClaim(services.db,loaded.claim,user)) return c.json({error:'not_found'},404);
    const object=await services.receiptStorage?.get(receipt.key); if(!object) return c.json({error:'not_found'},404);
    return new Response(object.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','Vary':'Cookie, Origin','X-Content-Type-Options':'nosniff'}});
  });
  return app;
}
