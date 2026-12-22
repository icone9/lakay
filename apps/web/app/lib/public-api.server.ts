export class PublicApiError extends Error {
  constructor(public kind: 'unconfigured' | 'unavailable' | 'not-found') { super(kind); }
}

type Procedure = 'impact.summary' | 'communities.list' | 'communities.ranking' | 'communities.get' | 'communities.sites' | 'cleanups.directory' | 'cleanups.publicGet' | 'teams.list' | 'teams.get' | 'providers.list' | 'providers.get' | 'reports.inBounds' | 'sites.inBounds';
/** Anonymous, bounded reads only. Incoming cookies and authorization are never forwarded. */
export async function publicApi(procedure: Procedure, input?: unknown, api = process.env.LAKAY_API_URL): Promise<unknown> {
  if (!api) throw new PublicApiError('unconfigured');
  try {
    const url = new URL(api);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && local && url.protocol === 'http:')) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('invalid origin');
    url.pathname = `/trpc/${procedure}`;
    if (input !== undefined) url.searchParams.set('input', JSON.stringify(input));
    const response = await fetch(url, { signal: AbortSignal.timeout(2500), redirect: 'error', headers: { Accept: 'application/json' } });
    if (response.status === 404) throw new PublicApiError('not-found');
    if (!response.ok) throw new Error('upstream unavailable');
    const body = await response.json() as { result?: { data?: unknown } };
    if (!body.result || !Object.hasOwn(body.result, 'data')) throw new Error('invalid response');
    return body.result.data;
  } catch (error) {
    if (error instanceof PublicApiError) throw error;
    throw new PublicApiError('unavailable');
  }
}
