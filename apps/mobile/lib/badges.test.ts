import { describe, expect, it } from "vitest";
import { badgesFor } from "./badges";

const none = { cleanups: 0, organized: 0, reports: 0, reportsCleaned: 0 };

describe("badgesFor", () => {
  it("earns nothing on a new account", () => {
    expect(badgesFor(none).filter((b) => b.earned)).toHaveLength(0);
  });
  it("unlocks by verified stats", () => {
    const earned = badgesFor({ ...none, cleanups: 5, reports: 1 })
      .filter((b) => b.earned)
      .map((b) => b.key);
    expect(earned).toEqual(["firstReport", "firstCleanup", "regular"]);
  });
});
