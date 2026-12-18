import { describe, expect, it } from "vitest";

import { getPlanPauseShiftDays, getPlanStatus, isPlanStatusReadOnly } from "./planStatus";

describe("plan status", () => {
  it("defaults missing or unknown statuses to active", () => {
    expect(getPlanStatus({})).toBe("active");
    expect(getPlanStatus({ plan_status: "unknown" })).toBe("active");
  });

  it("recognizes paused and completed statuses as read-only", () => {
    expect(getPlanStatus({ plan_status: "paused" })).toBe("paused");
    expect(getPlanStatus({ plan_status: "completed" })).toBe("completed");
    expect(isPlanStatusReadOnly("paused")).toBe(true);
    expect(isPlanStatusReadOnly("completed")).toBe(true);
    expect(isPlanStatusReadOnly("active")).toBe(false);
  });

  it("calculates pause length in calendar days", () => {
    expect(getPlanPauseShiftDays("2026-01-03T08:30:00", new Date("2026-01-08T10:00:00"))).toBe(5);
    expect(getPlanPauseShiftDays("2026-01-03T08:30:00", new Date("2026-01-03T23:00:00"))).toBe(0);
    expect(getPlanPauseShiftDays(null, new Date("2026-01-08T10:00:00"))).toBe(0);
  });

  it("rejects invalid pause timestamps or resuming before pause", () => {
    expect(() => getPlanPauseShiftDays("not-a-date")).toThrow("plan pause date");
    expect(() => getPlanPauseShiftDays("2026-01-08T10:00:00", new Date("2026-01-07T10:00:00"))).toThrow(
      "resume date cannot be before"
    );
  });
});
