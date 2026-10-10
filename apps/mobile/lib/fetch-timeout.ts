/**
 * fetch that gives up. On a phone, a request to an unreachable server (wrong Wi-Fi, API
 * not running, no signal) can hang for over a minute before the OS fails it — the app
 * would just spin. After `ms`, the request is aborted so the UI can say what's wrong.
 */
export const REQUEST_TIMEOUT_MS = 15_000;

export function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, ms = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  // Respect the caller's own cancellation too (React Query cancels on unmount).
  init.signal?.addEventListener?.("abort", () => controller.abort());
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}
