import { describe, expect, it } from "vitest";
import { parsePickupTime, pickupFields } from "./pickup-time";

describe("pickup time in Haiti", () => {
  it("uses Haiti's time zone in winter and summer regardless of the device zone", () => {
    expect(parsePickupTime("05/12/2026", "09:30")).toBe(Date.parse("2026-12-05T14:30:00Z"));
    expect(parsePickupTime("05/07/2026", "09:30")).toBe(Date.parse("2026-07-05T13:30:00Z"));
    expect(pickupFields("2026-12-06T01:15:00Z")).toEqual({ date: "05/12/2026", time: "20:15" });
  });
  it("rejects calendar rollovers, invalid hours, and daylight-saving gaps", () => {
    expect(parsePickupTime("31/02/2026", "09:00")).toBeNull();
    expect(parsePickupTime("29/02/2026", "09:00")).toBeNull();
    expect(parsePickupTime("05/12/2026", "24:00")).toBeNull();
    expect(parsePickupTime("05/12/2026", "09:60")).toBeNull();
    expect(parsePickupTime("08/03/2026", "02:30")).toBeNull();
    expect(parsePickupTime("2026-12-05", "09:30")).toBeNull();
  });
  it("accepts leap days and round trips the selected date and time", () => {
    const epoch = parsePickupTime("29/02/2028", "00:15");
    expect(epoch).not.toBeNull();
    expect(pickupFields(epoch!)).toEqual({ date: "29/02/2028", time: "00:15" });
  });
});
