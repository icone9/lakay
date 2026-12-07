/** Server-only configuration; no sessions, credentials or private API calls. */
export function httpsUrl(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || /^(localhost|127\.|0\.|\[::1\])/.test(url.hostname)) return null;
    return url.href;
  } catch { return null; }
}

export function siteOrigin(): string | null {
  const value = httpsUrl(process.env.SITE_URL);
  return value ? new URL(value).origin : null;
}

export function downloadUrl(): string | null {
  return httpsUrl(process.env.ANDROID_DOWNLOAD_URL);
}

type Summary = { cleanups: number; bags: number; communes: number; people: number; hotspotsCleaned: number };
export type PublicImpact = { status: 'ready'; summary: Summary } | { status: 'unconfigured' | 'unavailable' };
const summaryKeys = ['cleanups', 'bags', 'communes', 'people', 'hotspotsCleaned'] as const;

export function parseSummary(value: unknown): Summary | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (!summaryKeys.every(key => typeof row[key] === 'number' && Number.isSafeInteger(row[key]) && row[key] >= 0)) return null;
  return Object.fromEntries(summaryKeys.map(key => [key, row[key]])) as Summary;
}

export async function publicImpact(api = process.env.LAKAY_API_URL): Promise<PublicImpact> {
  if (!api) return { status: 'unconfigured' };
  try {
    const url = new URL(api);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && local && url.protocol === 'http:')) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return { status: 'unavailable' };
    url.pathname = '/trpc/impact.summary';
    url.searchParams.set('input', '{}');
    const response = await fetch(url, { signal: AbortSignal.timeout(2500), redirect: 'error', headers: { Accept: 'application/json' } });
    if (!response.ok) return { status: 'unavailable' };
    const body = await response.json() as { result?: { data?: unknown } };
    const summary = parseSummary(body.result?.data);
    return summary ? { status: 'ready', summary } : { status: 'unavailable' };
  } catch { return { status: 'unavailable' }; }
}
