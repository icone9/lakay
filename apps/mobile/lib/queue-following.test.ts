import { beforeEach, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({ storage: new Map<string, string>(), create: vi.fn(), upload: vi.fn(), deleted: [] as string[] }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => fake.storage.get(key) ?? null,
  setItem: async (key: string, value: string) => { fake.storage.set(key, value); },
} }));
vi.mock("expo-file-system", () => ({
  Paths: { document: { uri: "file:///documents" } },
  File: class {
    uri: string;
    constructor(base: string | { uri: string }, name?: string) { this.uri = `${typeof base === "string" ? base : base.uri}${name ? `/${name}` : ""}`; }
    copy() {}
    delete() { fake.deleted.push(this.uri); }
  },
}));
vi.mock("expo-network", () => ({ addNetworkStateListener: vi.fn() }));
vi.mock("react-native", () => ({ AppState: { addEventListener: vi.fn() } }));
vi.mock("./photos", () => ({ UploadError: class extends Error {}, uploadPhoto: fake.upload }));
vi.mock("./trpc-client", () => ({ trpcClient: { reports: { create: { mutate: fake.create } } } }));

beforeEach(() => {
  vi.resetModules(); fake.storage.clear(); fake.deleted.length = 0;
  fake.create.mockReset(); fake.upload.mockReset().mockResolvedValue({ id: "fresh-photo" });
});

it("retains the prior occurrence and uploaded evidence across an offline restart", async () => {
  fake.create.mockRejectedValueOnce(new Error("Network failure"));
  let queue = await import("./queue");
  const id = await queue.enqueueReport({ photoUri: "file:///camera.jpg", lat: 18.54, lng: -72.3, category: "general", severity: "small", previousReportId: "previous-cleaned-report" });
  expect((await queue.flushReports()).size).toBe(0);
  expect(fake.deleted).toHaveLength(0);
  vi.resetModules(); queue = await import("./queue");
  fake.create.mockResolvedValueOnce({ id: "new-return-report", duplicateOf: null });
  expect((await queue.flushReports()).get(id)).toEqual({ status: "sent", id: "new-return-report" });
  expect(fake.upload).toHaveBeenCalledTimes(1);
  for (const [input] of fake.create.mock.calls) expect(input).toMatchObject({ clientId: id, previousReportId: "previous-cleaned-report", photoId: "fresh-photo" });
  expect(JSON.parse(fake.storage.get("lakay.reportQueue")!)).toEqual([]);
});

it("finishes a queued return when another resident already reported it", async () => {
  fake.create.mockResolvedValue({ id: null, duplicateOf: "existing-return-report" });
  const queue = await import("./queue");
  const id = await queue.enqueueReport({ photoUri: "file:///camera.jpg", lat: 18.54, lng: -72.3, category: "general", severity: "small", previousReportId: "previous-cleaned-report" });
  expect((await queue.flushReports()).get(id)).toEqual({ status: "duplicate", existingId: "existing-return-report" });
  expect(fake.deleted).toHaveLength(1);
  expect((await queue.flushReports()).size).toBe(0);
});
