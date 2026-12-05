import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  storage: new Map<string, string>(), scheduled: new Map<string, unknown>(),
  permission: { granted: true, canAskAgain: true }, fail: false, failAt: 0, calls: 0,
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: vi.fn(async (key: string) => mock.storage.get(key) ?? null),
  setItem: vi.fn(async (key: string, value: string) => { mock.storage.set(key, value); }),
} }));
vi.mock("expo-notifications", () => ({
  setNotificationHandler: vi.fn(), AndroidImportance: { DEFAULT: 3 }, SchedulableTriggerInputTypes: { DATE: "date" },
  setNotificationChannelAsync: vi.fn(async () => undefined),
  getPermissionsAsync: vi.fn(async () => mock.permission),
  requestPermissionsAsync: vi.fn(async () => mock.permission),
  getAllScheduledNotificationsAsync: vi.fn(async () => [...mock.scheduled].map(([identifier, value]) => ({ ...value as object, identifier }))),
  cancelScheduledNotificationAsync: vi.fn(async (id: string) => { mock.scheduled.delete(id); }),
  scheduleNotificationAsync: vi.fn(async (item: { identifier: string }) => {
    mock.calls++;
    if (mock.fail || mock.calls === mock.failAt) throw new Error("OS scheduling failed");
    mock.scheduled.set(item.identifier, item); return item.identifier;
  }),
}));
import { Notifications, pruneRemindersForAccount, reminderPreferences, setCleanupReminder, syncReminders } from "./reminders";
const event = { id: "c1", title: "Delmas", startsAt: new Date(Date.now() + 48 * 3_600_000), status: "planned" };
beforeEach(() => { mock.storage.clear(); mock.scheduled.clear(); mock.permission = { granted: true, canAskAgain: true }; mock.fail = false; mock.failAt = 0; mock.calls = 0; vi.clearAllMocks(); });

describe("device reminder lifecycle", () => {
  it("schedules once, reconciles changed dates, and cancels on leaving or signing out", async () => {
    await setCleanupReminder("a", "c1", true, [event]);
    expect(mock.scheduled.size).toBe(2);
    await syncReminders("a", [event]);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
    const old = [...mock.scheduled.keys()];
    await syncReminders("a", [{ ...event, startsAt: new Date(Date.now() + 72 * 3_600_000) }]);
    expect(old.some((id) => mock.scheduled.has(id))).toBe(false);
    await syncReminders("a", []);
    expect(mock.scheduled.size).toBe(0);
    await syncReminders("a", [event]);
    await syncReminders(null, []);
    expect(mock.scheduled.size).toBe(0);
  });
  it("does not schedule or store consent after denied permissions or scheduling failure", async () => {
    mock.permission = { granted: false, canAskAgain: false };
    expect(await setCleanupReminder("a", "c1", true, [event])).toBe("denied");
    expect(await reminderPreferences("a")).toEqual([]);
    mock.permission.granted = true; mock.fail = true;
    await expect(setCleanupReminder("a", "c1", true, [event])).rejects.toThrow("OS scheduling failed");
    expect(await reminderPreferences("a")).toEqual([]);
  });
  it("rolls back a partly scheduled pair if the second OS request fails", async () => {
    mock.failAt = 2;
    await expect(setCleanupReminder("a", "c1", true, [event])).rejects.toThrow("OS scheduling failed");
    expect(mock.scheduled.size).toBe(0);
    expect(await reminderPreferences("a")).toEqual([]);
  });
  it("isolates accounts and leaves unrelated notifications intact", async () => {
    mock.scheduled.set("other-feature", {});
    await setCleanupReminder("a", "c1", true, [event]);
    await pruneRemindersForAccount("b");
    expect([...mock.scheduled.keys()]).toEqual(["other-feature"]);
    await syncReminders("b", [event]);
    expect([...mock.scheduled.keys()]).toEqual(["other-feature"]);
    expect(await reminderPreferences("b")).toEqual([]);
  });
  it("does not claim to schedule alerts whose lead times have already passed", async () => {
    const soon = { ...event, startsAt: new Date(Date.now() + 30 * 60_000) };
    expect(await setCleanupReminder("a", "c1", true, [soon])).toBe("too-late");
    expect(Notifications.getPermissionsAsync).not.toHaveBeenCalled();
    expect(mock.scheduled.size).toBe(0);
    expect(await reminderPreferences("a")).toEqual([]);
  });
  it("can disable one cleanup without a server snapshot while preserving another", async () => {
    const other = { ...event, id: "c2" };
    await setCleanupReminder("a", "c1", true, [event, other]);
    await setCleanupReminder("a", "c2", true, [event, other]);
    await setCleanupReminder("a", "c1", false, []);
    expect(mock.scheduled.size).toBe(2);
    expect(await reminderPreferences("a")).toEqual(["c2"]);
  });
  it("disables opted-in alerts without affecting future sign-in preferences of another user", async () => {
    await setCleanupReminder("a", "c1", true, [event]);
    await setCleanupReminder("a", "c1", false, [event]);
    expect(await reminderPreferences("a")).toEqual([]);
    expect(mock.scheduled.size).toBe(0);
  });
});
