/** Only known internal detail/list routes can resume after sign-in or onboarding. */
export function authReturnPath(value: unknown): `/cleanup/${string}` | `/report/${string}` | "/following" | null {
  if (value === "/following") return value;
  return typeof value === "string" && /^\/(cleanup|report)\/(?!new$)[\w-]{1,64}$/.test(value)
    ? value as `/cleanup/${string}` | `/report/${string}` : null;
}
