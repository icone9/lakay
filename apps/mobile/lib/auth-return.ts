/** Only known internal detail/list routes can resume after sign-in or onboarding. */
export function authReturnPath(value: unknown): `/cleanup/${string}` | `/report/${string}` | `/teams/${string}` | `/providers/${string}` | `/invoices/${string}` | `/company-account/${string}` | `/company-payouts/${string}` | `/service-pickups/${string}` | `/households/${string}` | "/households" | "/providers" | "/teams" | "/following" | null {
  if (value === "/households" || value === "/households/addresses" || value === "/providers" || value === "/providers/new" || value === "/following" || value === "/teams" || value === "/teams/new") return value;
  return typeof value === "string" && /^\/(cleanup|report|teams|providers|households|invoices|company-account|company-payouts|service-pickups)\/(?!new$)[\w-]{1,64}$/.test(value)
    ? value as `/invoices/${string}` | `/company-account/${string}` | `/company-payouts/${string}` | `/service-pickups/${string}` | `/households/${string}` | `/providers/${string}` | `/cleanup/${string}` | `/report/${string}` | `/teams/${string}` : null;
}
