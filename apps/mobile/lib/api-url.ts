/** A standalone build must never silently point at the user's own phone. */
export function apiUrlForRuntime(explicit: string | undefined, metroHost: string | undefined, development: boolean): string {
  if (explicit) {
    const candidate = explicit.replace(/\/$/, "");
    const url = new URL(candidate);
    if (url.origin !== candidate || url.username || url.password || !["http:", "https:"].includes(url.protocol)) throw new Error("Invalid API origin");
    if (!development && (url.protocol !== "https:" || /^(localhost|127\.|0\.|\[::1\])/.test(url.hostname))) throw new Error("Release API origin must use public HTTPS");
    return candidate;
  }
  if (!development) throw new Error("Release API origin is missing");
  return `http://${metroHost ?? "localhost"}:3101`;
}
