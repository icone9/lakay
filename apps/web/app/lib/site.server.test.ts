import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpsUrl, parseSummary, publicImpact } from './site.server';
afterEach(() => vi.unstubAllGlobals());

describe('public landing data', () => {
  it('only exposes usable HTTPS download destinations', () => {
    for (const value of [undefined, '', 'javascript:alert(1)', 'http://example.com/app.apk', 'https://user:secret@example.com', 'https://localhost/app.apk']) expect(httpsUrl(value)).toBeNull();
    expect(httpsUrl('https://downloads.example.com/lakay.apk')).toBe('https://downloads.example.com/lakay.apk');
  });
  it('keeps unavailable data distinct from a genuine zero impact', async () => {
    const summary = { cleanups: 0, bags: 0, communes: 0, people: 0, hotspotsCleaned: 0 };
    expect(parseSummary(summary)).toEqual(summary);
    expect(parseSummary({ ...summary, bags: -1 })).toBeNull();
    expect(parseSummary({ ...summary, people: '0' })).toBeNull();
    expect(await publicImpact('')).toEqual({ status: 'unconfigured' });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await publicImpact('https://api.example.com')).toEqual({ status: 'unavailable' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ result: { data: summary } })));
    expect(await publicImpact('https://api.example.com')).toEqual({ status: 'ready', summary });
  });
  it('never converts an error or malformed response into public counts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: 'unavailable' }, { status: 503 })));
    expect(await publicImpact('https://api.example.com')).toEqual({ status: 'unavailable' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ result: { data: { cleanups: 120 } } })));
    expect(await publicImpact('https://api.example.com')).toEqual({ status: 'unavailable' });
  });
});
