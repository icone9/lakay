import type { Config } from './config';

/** Web cookies are trusted only on configured origins; native clients send no Origin. */
export function trustedOrigins(config: Config): string[] {
  const origins=[new URL(config.APP_URL).origin,'lakay://'];
  if(config.WEB_APP_URL) origins.push(new URL(config.WEB_APP_URL).origin);
  if(config.NODE_ENV!=='production') {
    const local=new URL(config.APP_URL);local.port='8082';origins.push(local.origin,'exp://');
  }
  return [...new Set(origins)];
}
export function allowedOrigin(config: Config, origin: string): boolean {
  return trustedOrigins(config).includes(origin);
}
