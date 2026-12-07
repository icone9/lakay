import { data } from 'react-router';
import { PublicApiError } from './public-api.server';

export function publicFailure(error: unknown, detail = false): never {
  if (error instanceof Response) throw error;
  throw new Response('Enfòmasyon yo pa disponib.', { status: detail && error instanceof PublicApiError && error.kind === 'not-found' ? 404 : 503, headers: { 'Cache-Control': 'no-store' } });
}
export function failedList(error: unknown) {
  return error instanceof PublicApiError && error.kind === 'unconfigured' ? 'unconfigured' as const : 'unavailable' as const;
}
export function unavailable<T>(result: T) { return data(result, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
export function publicHeaders({ loaderHeaders, errorHeaders }: { loaderHeaders: Headers; errorHeaders: Headers | undefined }) {
  return { 'Cache-Control': errorHeaders?.get('Cache-Control') ?? loaderHeaders.get('Cache-Control') ?? 'public, max-age=30', 'X-Content-Type-Options': 'nosniff' };
}
