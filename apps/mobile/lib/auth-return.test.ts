import { expect, it } from "vitest";
import { authReturnPath } from "./auth-return";

it("resumes following and report details without allowing external or privileged destinations", () => {
  for (const path of ["/invoices/invoice-123", "/company-account/company-123", "/company-payouts/payout-123", "/service-pickups/job-123", "/households", "/households/addresses", "/households/request-123", "/providers", "/providers/new", "/providers/provider-123", "/teams", "/teams/new", "/teams/team-123"]) expect(authReturnPath(path)).toBe(path);
  expect(authReturnPath("/following")).toBe("/following");
  expect(authReturnPath("/report/abc-123")).toBe("/report/abc-123");
  expect(authReturnPath("/cleanup/a_12")).toBe("/cleanup/a_12");
  for (const value of ["https://bad.test", "//bad.test", "/admin", "/report/new", "/cleanup/new", "/report/../admin", "/following?url=bad", "/report/x?admin=true", "/providers/x/edit", "/households/new", "/households/x?other=1", "/households/x/edit", "/providers/new?url=bad", ["/report/x"], "/report/" + "a".repeat(65)]) {
    expect(authReturnPath(value)).toBeNull();
  }
});
