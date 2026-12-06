import { type StringKey, STRINGS } from "./strings";

/**
 * The app speaks Kreyòl only. `t` looks a key up in lib/strings.ts and fills `{vars}`;
 * `errorText` turns an API error key ("too_far") into a sentence.
 */
function lookup(key: string): string | undefined {
  let node: unknown = STRINGS;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}

export function t(key: StringKey, vars?: Record<string, string | number>): string {
  let text = lookup(key) ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, String(v));
  }
  return text;
}

export function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (/network request failed|fetch failed|failed to fetch|timeout/i.test(message)) return t("errors.offline");
  const known = lookup(`errors.${message}`);
  // Anything without a translation is a bug or an unexpected failure: say so in dev.
  if (!known && __DEV__) console.warn("[lakay] untranslated error:", error);
  return known ?? t("errors.generic");
}

const I18N = { t, errorText } as const;

/** Kept as a hook so screens read the same as before; there is no state behind it. */
export function useI18n() {
  return I18N;
}
