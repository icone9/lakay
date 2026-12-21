/**
 * Which push registration calls to make when the signed-in account or this phone's
 * token changes. Pure, so it is tested without a phone.
 */
export type PushRecord = { userId: string; token: string };

export function pushChanges(previous: PushRecord | null, next: PushRecord | null): {
  /** Register `next` with the API. */
  register: PushRecord | null;
  /** Stop pushing this old token (signed out, another account, or a rotated token). */
  release: string | null;
} {
  const same = previous && next && previous.userId === next.userId && previous.token === next.token;
  if (same) return { register: null, release: null };
  return {
    register: next,
    // Registering the same token for a new account moves it on the server already.
    release: previous && previous.token !== next?.token ? previous.token : null,
  };
}
