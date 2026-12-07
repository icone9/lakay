import { afterEach, expect, it, vi } from 'vitest';
import { providerDetail, providerDirectory } from './providers.server';
import { money, providerPageUrl, readProviderFilters } from './providers';
const profile = { id: 'provider-1', name: 'Koleksyon', description: 'A local collection service', disposalPolicy: 'Authorized disposal location', serviceAreas: [{ communityId: 'delmas', details: 'Delmas 33 and nearby streets' }] };
const plan = { id: 'plan-1', name: 'Plan fanmi', description: 'Weekly collections', currency: 'HTG', billingPeriod: 'monthly', priceMinor: 150025, weekdays: [4,1], windowStart: '08:00', windowEnd: '12:00', bagsPerPickup: 2, acceptedWaste: 'Household bags', excludedWaste: 'Medical waste', terms: 'Confirm the exact address before service.', status: 'published' };
afterEach(() => { vi.unstubAllGlobals();vi.unstubAllEnvs(); });
function response(value: unknown, status = 200) { vi.stubEnv('LAKAY_API_URL', 'https://api.test');vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ result: { data: value } }, { status }))); }
it('serializes only public profile and plan fields, excluding unpublished plans', async () => {
 response({ ...profile, private: { contactPhone: '+50937000001', history: ['secret'] }, ownerId: 'owner-secret', canManage: true, plans: [{ ...plan, clientId: 'private-client-id', providerId: 'provider-1', version: 8 }, { ...plan, id: 'draft-plan', status: 'draft' }, { ...plan, id: 'paused-plan', status: 'paused' }] });
 const result = await providerDetail('provider-1');expect(result.plans).toHaveLength(1);expect(result.plans[0]?.weekdays).toEqual([1,4]);
 for (const secret of ['private', 'contactPhone', 'history', 'ownerId', 'clientId', 'canManage', 'version']) expect(JSON.stringify(result)).not.toContain(secret);
 expect(vi.mocked(fetch).mock.calls[0]?.[0].toString()).toContain('accountId');expect(vi.mocked(fetch).mock.calls[0]?.[1]?.headers).toEqual({ Accept: 'application/json' });
});
it('rejects unsupported billing and malformed schedules instead of misrepresenting prices', async () => {
 for (const change of [{ currency: 'USD' }, { billingPeriod: 'weekly' }, { priceMinor: -1 }, { weekdays: [1,1] }, { weekdays: [7] }, { windowStart: '25:00' }, { windowStart: '13:00' }, { bagsPerPickup: 0 }]) {
  response({ ...profile, plans: [{ ...plan, ...change }] });await expect(providerDetail('provider-1')).rejects.toMatchObject({ kind: 'unavailable' });
 }
 expect(money(150025)).toMatch(/1.*500,25 HTG/);
});
it('bounds provider pages and preserves string cursor pagination independently of filters', async () => {
 response({ items: [profile], nextCursor: 'provider-1' });expect((await providerDirectory({ communityId: 'delmas' })).nextCursor).toBe('provider-1');
 response({ items: Array(21).fill(profile), nextCursor: null });await expect(providerDirectory({})).rejects.toMatchObject({ kind: 'unavailable' });
 const path = providerPageUrl({ communityId: 'delmas', cursor: 'provider-1' });expect(readProviderFilters('https://lakay.test'+path)).toEqual({ communityId: 'delmas', cursor: 'provider-1' });
 expect(providerPageUrl({ communityId: 'carrefour' })).toBe('/providers?community=carrefour');
 for (const query of ['cursor=null%7B', 'community=../private']) expect(() => readProviderFilters('https://lakay.test/providers?'+query)).toThrow();
});
it('keeps empty lists, missing providers and outages distinct', async () => {
 response({ items: [], nextCursor: null });expect((await providerDirectory({})).items).toEqual([]);
 response({},404);await expect(providerDetail('hidden-provider')).rejects.toMatchObject({ kind: 'not-found' });
 response({},503);await expect(providerDirectory({})).rejects.toMatchObject({ kind: 'unavailable' });
});

it('keeps impact totals national while filtering only verified gallery results', async () => {
 const { loader } = await import('../routes/impact');
 const summary = { cleanups: 5, bags: 20, people: 4, communes: 2, hotspotsCleaned: 1 };
 vi.stubEnv('LAKAY_API_URL','https://api.test');
 const requests: URL[] = [];
 vi.stubGlobal('fetch', vi.fn(async (url: URL) => { requests.push(new URL(url));return Response.json({ result: { data: url.pathname.endsWith('impact.summary') ? summary : url.pathname.endsWith('communities.list') ? [{id:'delmas',name:'Delmas'}] : {items:[],nextCursor:null} } }); }));
 const result = await loader({request:new Request('https://lakay.test/impact?community=delmas'),params:{}} as never);
 expect(result).toMatchObject({communityId:'delmas',impact:{status:'ready',summary},items:[]});
 const input = (name: string) => JSON.parse(requests.find(u=>u.pathname.endsWith(name))!.searchParams.get('input')!);
 expect(input('impact.summary')).toEqual({});expect(input('cleanups.directory')).toMatchObject({communityId:'delmas',scope:'verified'});
});

it('preserves available impact sections during partial outages and returns uncached 503', async () => {
 const { loader, headers } = await import('../routes/impact');
 vi.stubEnv('LAKAY_API_URL','https://api.test');
 for (const failing of ['impact.summary','cleanups.directory']) {
  vi.stubGlobal('fetch',vi.fn(async (url: URL) => url.pathname.endsWith(failing) ? new Response('offline',{status:503}) : Response.json({result:{data:url.pathname.endsWith('impact.summary') ? {cleanups:0,bags:0,people:0,communes:0,hotspotsCleaned:0} : url.pathname.endsWith('communities.list') ? [] : {items:[],nextCursor:null}}})));
  const result = await loader({request:new Request('https://lakay.test/impact'),params:{}} as never);
  expect(result).toMatchObject({init:{status:503,headers:{'Cache-Control':'no-store'}}});
  const value = (result as { data: { impact: {status:string}; issue: string|null } }).data;
  expect(value.impact.status).toBe(failing === 'impact.summary' ? 'unavailable':'ready');expect(value.issue).toBe(failing === 'cleanups.directory' ? 'unavailable':null);
 }
 expect(headers({loaderHeaders:new Headers({'Cache-Control':'no-store'}),errorHeaders:undefined})['Cache-Control']).toBe('no-store');
});
