import { beforeEach, expect, it } from 'vitest';
import { createApp } from './app';
import { testKit, type TestKit } from './test-kit';
import type { Services } from './lib/context';
let kit:TestKit;
beforeEach(async()=>{kit=await testKit();});
it('serves a schema/seed health check and rejects untrusted credentialed browser requests',async()=>{
  const services={db:kit.db,config:{NODE_ENV:'production',APP_URL:'https://api.lakay.app',WEB_APP_URL:'https://lakay.app',AUTH_SECRET:'not-used-by-this-stub'},
    receiptStorage:{},auth:{handler:()=>new Response('{}'),api:{getSession:async()=>null}}} as unknown as Services;
  const app=createApp(()=>services);
  const healthy=await app.request('/health');expect(healthy.status).toBe(200);expect(await healthy.json()).toEqual({ok:true});expect(healthy.headers.get('cache-control')).toBe('no-store');
  const blocked=await app.request('/trpc/me.get',{headers:{Origin:'https://untrusted.test'}});expect(blocked.status).toBe(403);expect(blocked.headers.get('access-control-allow-origin')).toBeNull();
  const allowed=await app.request('/api/auth/get-session',{headers:{Origin:'https://lakay.app'}});expect(allowed.headers.get('access-control-allow-origin')).toBe('https://lakay.app');
  const csrf=await app.request('/api/photos',{method:'POST',headers:{Origin:'https://untrusted.test'}});expect(csrf.status).toBe(403);
  services.receiptStorage=undefined;expect((await app.request('/health')).status).toBe(503);
});
