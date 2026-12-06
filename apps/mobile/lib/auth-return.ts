/** Only known internal detail/list routes can resume after sign-in or onboarding. */
export function authReturnPath(value: unknown): `/cleanup/${string}` | `/report/${string}` | `/teams/${string}` | "/teams" | "/following" | null {
  if (value === "/following" || value === "/teams" || value === "/teams/new") return value;
  return typeof value === "string" && /^\/(cleanup|report|teams)\/(?!new$)[\w-]{1,64}$/.test(value)
    ? value as `/cleanup/${string}` | `/report/${string}` | `/teams/${string}` : null;
}
