import { describe, expect, it } from "vitest";
import { newClientId, trpcFailureAction } from "./queue-policy";

describe("trpcFailureAction", () => {
  it("drops reports the server will never accept", () => {
    expect(trpcFailureAction("BAD_REQUEST")).toBe("drop");
    expect(trpcFailureAction("CONFLICT")).toBe("drop");
  });
  it("keeps reports that can succeed later", () => {
    expect(trpcFailureAction("UNAUTHORIZED")).toBe("wait");
    expect(trpcFailureAction("TOO_MANY_REQUESTS")).toBe("wait");
    expect(trpcFailureAction("INTERNAL_SERVER_ERROR")).toBe("wait");
    expect(trpcFailureAction(undefined)).toBe("wait");
  });
});

describe("newClientId", () => {
  it("is long enough for the API and unique", () => {
    const a = newClientId();
    expect(a.length).toBeGreaterThanOrEqual(8);
    expect(newClientId()).not.toBe(a);
  });
});
