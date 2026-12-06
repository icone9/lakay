/** Only known internal detail/list routes can resume after sign-in or onboarding. */
export function authReturnPath(value: unknown): `/cleanup/${string}` | `/report/${string}` | `/teams/${string}` | `/providers/${string}` | "/providers" | "/teams" | "/following" | null {
  if (value === "/providers" || value === "/providers/new" || value === "/following" || value === "/teams" || value === "/teams/new") return value;
  return typeof value === "string" && /^\/(cleanup|report|teams|providers)\/(?!new$)[\w-]{1,64}$/.test(value)
    ? value as `/providers/${string}` | `/cleanup/${string}` | `/report/${string}` | `/teams/${string}` : null;
}
