import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { everyLoaded, isKept, procedureOf } from "./offline-cache";

describe("offline cache", () => {
  it("keeps public browsing only, never the user's own data", () => {
    expect(isKept([["reports", "inBounds"], { input: {}, type: "query" }])).toBe(true);
    expect(isKept([["communities", "ranking"], { input: { method: "vote", period: "week" }, type: "query" }])).toBe(true);
    for (const own of [["me", "get"], ["communities", "myVote"], ["payments", "destination"], ["households", "mine"], ["invoices", "list"]])
      expect(isKept([own, { type: "query" }])).toBe(false);
    expect(isKept(["not-trpc"])).toBe(false);
    expect(procedureOf([["sites", "inBounds"]])).toBe("sites.inBounds");
  });

  it("gathers every loaded place of a map list, once each", () => {
    const client = new QueryClient();
    client.setQueryData([["reports", "inBounds"], { input: { minLat: 1 }, type: "query" }], [{ id: "a" }, { id: "b" }]);
    client.setQueryData([["reports", "inBounds"], { input: { minLat: 2 }, type: "query" }], [{ id: "b" }, { id: "c" }]);
    client.setQueryData([["sites", "inBounds"], { input: { minLat: 1 }, type: "query" }], [{ id: "s" }]);
    expect(everyLoaded<{ id: string }>(client, "reports.inBounds")?.map((r) => r.id).sort()).toEqual(["a", "b", "c"]);
    expect(everyLoaded(client, "cleanups.inBounds")).toBeUndefined();
  });
});
