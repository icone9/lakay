/** Everything the API reads from its environment, on either host. */
export type Config = {
  NODE_ENV: string;
  APP_URL: string;
  AUTH_SECRET: string;
  /**
   * Public base URL photos are served from (e.g. R2's public domain). Unset, photo
   * URLs are relative (`/media/…`) and the app resolves them against the API URL it
   * already knows — so a phone on the LAN works without APP_URL being its IP.
   */
  MEDIA_URL?: string;
  /** Optional deployed web client used on invitation preview pages. */
  WEB_APP_URL?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_FROM?: string;
  /** Beeper (notifications: in-app inbox + push). Unset outside production, notices are logged. */
  BEEPER_PROJECT_ID?: string;
  BEEPER_SERVER_KEY?: string;
  /** Only to override the SDK's own API origin; never the dashboard. */
  BEEPER_BASE_URL?: string;
  /**
   * Icone Pay (every payment and payout). Both keys required in production. Unset in
   * development, a local fake checkout is used instead (see lib/payments.ts).
   */
  ICONE_PAY_API_KEY?: string;
  /** The app's webhook Signing Secret (`whsec_…`), not the API key. */
  ICONE_PAY_SIGNING_SECRET?: string;
  /** `test` uses Icone Pay's test endpoint. Defaults to `live` in production, else `test`. */
  ICONE_PAY_MODE?: "test" | "live";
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
  const config: Config = {
    NODE_ENV: str("NODE_ENV") ?? "development",
    APP_URL: required("APP_URL"),
    AUTH_SECRET: required("AUTH_SECRET"),
    MEDIA_URL: str("MEDIA_URL"),
    WEB_APP_URL: str("WEB_APP_URL"),
    TWILIO_ACCOUNT_SID: str("TWILIO_ACCOUNT_SID"),
    TWILIO_AUTH_TOKEN: str("TWILIO_AUTH_TOKEN"),
    TWILIO_FROM: str("TWILIO_FROM"),
    BEEPER_PROJECT_ID: str("BEEPER_PROJECT_ID"),
    BEEPER_SERVER_KEY: str("BEEPER_SERVER_KEY"),
    BEEPER_BASE_URL: str("BEEPER_BASE_URL"),
    ICONE_PAY_API_KEY: str("ICONE_PAY_API_KEY"),
    ICONE_PAY_SIGNING_SECRET: str("ICONE_PAY_SIGNING_SECRET"),
    ICONE_PAY_MODE: "test",
  };
  const mode = str("ICONE_PAY_MODE");
  if (mode && mode !== "test" && mode !== "live") throw new Error("ICONE_PAY_MODE must be test or live");
  config.ICONE_PAY_MODE = (mode as "test" | "live" | undefined) ?? (config.NODE_ENV === "production" ? "live" : "test");
  if (config.NODE_ENV !== "production" && Boolean(config.ICONE_PAY_API_KEY) !== Boolean(config.ICONE_PAY_SIGNING_SECRET)) throw new Error("ICONE_PAY_API_KEY and ICONE_PAY_SIGNING_SECRET go together");
  if (config.NODE_ENV === "production") {
    const origin = (value: string, key: string) => {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.origin !== value || url.username || url.password || /^(localhost|127\.|0\.|\[::1\])/.test(url.hostname)) {
        throw new Error(`${key} must be a public HTTPS origin`);
      }
    };
    origin(config.APP_URL, "APP_URL");
    if (config.WEB_APP_URL) origin(config.WEB_APP_URL, "WEB_APP_URL");
    if (config.AUTH_SECRET.trim().length < 32 || /change.?me|replace|placeholder|example/i.test(config.AUTH_SECRET)) throw new Error("AUTH_SECRET must be a non-placeholder secret of at least 32 characters");
    for (const key of ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM", "BEEPER_PROJECT_ID", "BEEPER_SERVER_KEY", "ICONE_PAY_API_KEY", "ICONE_PAY_SIGNING_SECRET"] as const) {
      if (!config[key]?.trim() || /change.?me|replace|placeholder|example/i.test(config[key]!)) throw new Error(`${key} is required in production`);
    }
    if (!/^AC[0-9a-f]{32}$/i.test(config.TWILIO_ACCOUNT_SID!)) throw new Error("TWILIO_ACCOUNT_SID must be a valid account SID");
    if (!/^[0-9a-f]{32}$/i.test(config.TWILIO_AUTH_TOKEN!)) throw new Error("TWILIO_AUTH_TOKEN must be a valid auth token");
    if (!config.ICONE_PAY_SIGNING_SECRET!.startsWith("whsec_")) throw new Error("ICONE_PAY_SIGNING_SECRET must be the webhook signing secret (whsec_…)");
    if (config.BEEPER_BASE_URL && !config.BEEPER_BASE_URL.startsWith("https://")) throw new Error("BEEPER_BASE_URL must use HTTPS in production");
    if (config.MEDIA_URL && !config.MEDIA_URL.startsWith("https://")) throw new Error("MEDIA_URL must use HTTPS in production");
  }
  return config;
}

export function mediaUrl(config: Config, key: string): string {
  if (!config.MEDIA_URL) return `/media/${key}`;
  const base = config.MEDIA_URL;
  return `${base.endsWith("/") ? base : `${base}/`}${key}`;
}
