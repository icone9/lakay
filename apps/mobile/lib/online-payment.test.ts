import { describe, expect, it } from "vitest";
import { isFinal, nextState, POLL_FOR_MS, returnedPayment } from "./online-payment";

describe("returning from Icone Pay", () => {
  it("reads only Lakay's own return links", () => {
    expect(returnedPayment("lakay://pay/abc_12-3?result=success")).toEqual({ attemptId: "abc_12-3", result: "success" });
    expect(returnedPayment("lakay:///pay/abc?result=cancel")).toEqual({ attemptId: "abc", result: "cancel" });
    expect(returnedPayment("lakay://pay/abc?result=anything")).toEqual({ attemptId: "abc", result: "cancel" });
    expect(returnedPayment("lakay://pay/abc")).toEqual({ attemptId: "abc", result: "cancel" });
    for (const url of [null, "", "https://evil.test/pay/abc?result=success", "lakay://invoices/abc", "lakay://pay/a/b", "lakay://pay/"]) expect(returnedPayment(url)).toBeNull();
  });
});

describe("waiting for the payment to be recorded", () => {
  it("trusts only what the API recorded", () => {
    expect(nextState("paid", "cancel", 0)).toBe("paid");
    expect(nextState("unapplied", "success", 0)).toBe("unapplied");
    expect(nextState("refunded", null, 0)).toBe("unapplied");
    expect(nextState("failed", "success", 0)).toBe("failed");
  });
  it("stops at a cancel, and after a while without news", () => {
    expect(nextState("started", "cancel", 0)).toBe("cancelled");
    expect(nextState("started", "success", 0)).toBe("waiting");
    expect(nextState("started", null, POLL_FOR_MS - 1)).toBe("waiting");
    expect(nextState("started", "success", POLL_FOR_MS)).toBe("timeout");
    expect(isFinal("waiting")).toBe(false);
    expect(isFinal("timeout")).toBe(true);
  });
});
