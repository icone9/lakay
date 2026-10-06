/** Everything the API reads from its environment, on either host. */
export type Config = {
  NODE_ENV: string;
  APP_URL: string;
  AUTH_SECRET: string;
  DATABASE_URL: string;
  DATABASE_AUTH_TOKEN?: string;
  /**
   * Public base URL photos are served from (e.g. R2's public domain). Unset, photo
   * URLs are relative (`/media/…`) and the app resolves them against the API URL it
   * already knows — so a phone on the LAN works without APP_URL being its IP.
   */
  MEDIA_URL?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_FROM?: string;
};

export function readConfig(env: Record<string, unknown>): Config {
  const str = (key: string) => {
    const value = env[key];
    return typeof value === "string" && value !== "" ? value : undefined;
  };
  const required = (key: string) => {
    const value = str(key);
    if (!value) throw new Error(`Missing required env var ${key}`);
    return value;
  };
  return {
    NODE_ENV: str("NODE_ENV") ?? "development",
    APP_URL: required("APP_URL"),
    AUTH_SECRET: required("AUTH_SECRET"),
    DATABASE_URL: required("DATABASE_URL"),
    DATABASE_AUTH_TOKEN: str("DATABASE_AUTH_TOKEN"),
    MEDIA_URL: str("MEDIA_URL"),
    TWILIO_ACCOUNT_SID: str("TWILIO_ACCOUNT_SID"),
    TWILIO_AUTH_TOKEN: str("TWILIO_AUTH_TOKEN"),
    TWILIO_FROM: str("TWILIO_FROM"),
  };
}

export function mediaUrl(config: Config, key: string): string {
  if (!config.MEDIA_URL) return `/media/${key}`;
  const base = config.MEDIA_URL;
  return `${base.endsWith("/") ? base : `${base}/`}${key}`;
}
