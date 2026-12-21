import { describe, expect, it } from "vitest";
import { isServerNotification, notificationPath } from "./notification-route";
import { pushChanges } from "./push-plan";

describe("notificationPath", () => {
  it("opens the cleanup for cleanup notifications", () => {
    for (const kind of ["cleanup_confirm_needed", "cleanup_verified", "cleanup_report_cleaned", "cleanup_rejected"]) {
      expect(notificationPath({ kind, cleanupId: "abc_123-X" })).toBe("/cleanup/abc_123-X");
      expect(notificationPath({ kind, cleanupId: "abc", url: "/cleanup/abc" })).toBe("/cleanup/abc");
    }
  });

  it("opens every screen the API links to", () => {
    for (const url of ["/report/r1", "/campaigns/c1", "/claims/c1", "/providers/p1", "/invoices/i1",
      "/company-payouts/p1", "/payouts/p1", "/admin/review/c1", "/admin/providers"]) {
      expect(notificationPath({ kind: "any", url })).toBe(url);
    }
  });

  it("never opens an external or unknown path", () => {
    expect(notificationPath({ kind: "cleanup_verified", cleanupId: "../admin" })).toBe("/notifications");
    expect(notificationPath({ kind: "any", url: "/admin/review/x/../../funds" })).toBe("/notifications");
    expect(notificationPath({ kind: "any", url: "/admin/funds" })).toBe("/notifications");
    expect(notificationPath({ kind: "new_kind", url: "https://evil.example" })).toBe("/notifications");
    expect(notificationPath({ kind: "new_kind", url: "//evil.example/cleanup/x" })).toBe("/notifications");
    expect(notificationPath({ kind: "new_kind", url: "/admin" })).toBe("/notifications");
    expect(notificationPath({ kind: "new_kind", url: "/cleanup/abc" })).toBe("/cleanup/abc");
    expect(notificationPath(null)).toBe("/notifications");
  });

  it("leaves local reminders to the reminder handler", () => {
    expect(isServerNotification({ kind: "cleanup-reminder", cleanupId: "a" })).toBe(false);
    expect(isServerNotification({ kind: "cleanup_verified", cleanupId: "a", url: "/cleanup/a" })).toBe(true);
    expect(isServerNotification({})).toBe(false);
  });
});

describe("pushChanges", () => {
  const a = { userId: "u1", token: "t1" };
  it("does nothing when nothing changed", () => {
    expect(pushChanges(a, { ...a })).toEqual({ register: null, release: null });
  });
  it("registers a first token, and releases on sign-out", () => {
    expect(pushChanges(null, a)).toEqual({ register: a, release: null });
    expect(pushChanges(a, null)).toEqual({ register: null, release: "t1" });
  });
  it("releases a rotated token, but not one moved to another account", () => {
    expect(pushChanges(a, { userId: "u1", token: "t2" })).toEqual({ register: { userId: "u1", token: "t2" }, release: "t1" });
    expect(pushChanges(a, { userId: "u2", token: "t1" })).toEqual({ register: { userId: "u2", token: "t1" }, release: null });
  });
});
