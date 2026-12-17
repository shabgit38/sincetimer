import { describe, expect, it } from "vitest";

import {
  getCurrentWeekWindow,
  getWeeklyActivityCounts,
  getWeeklyItemStatuses,
  isDateWithinCurrentWeek,
} from "./weeklyStatus";

describe("getCurrentWeekWindow", () => {
  it("returns the Monday-to-Sunday window throughout the week", () => {
    const window = getCurrentWeekWindow(new Date(2026, 9, 31, 12));

    expect(window?.start).toEqual(new Date(2026, 9, 26, 0, 0, 0, 0));
    expect(window?.end).toEqual(new Date(2026, 10, 1, 23, 59, 59, 999));
  });

  it("returns the same week window on Monday", () => {
    const window = getCurrentWeekWindow(new Date(2026, 9, 26, 12));

    expect(window.start).toEqual(new Date(2026, 9, 26, 0, 0, 0, 0));
    expect(window.end).toEqual(new Date(2026, 10, 1, 23, 59, 59, 999));
  });
});

describe("isDateWithinCurrentWeek", () => {
  it("includes the local Monday and Sunday boundaries", () => {
    const window = getCurrentWeekWindow(new Date(2026, 9, 31, 12));

    expect(isDateWithinCurrentWeek(new Date(2026, 9, 26, 0).toISOString(), window)).toBe(true);
    expect(isDateWithinCurrentWeek(new Date(2026, 10, 1, 23, 59, 59, 999).toISOString(), window)).toBe(true);
  });

  it("excludes dates outside the review week and invalid dates", () => {
    const window = getCurrentWeekWindow(new Date(2026, 9, 31, 12));

    expect(isDateWithinCurrentWeek(new Date(2026, 9, 25, 23, 59).toISOString(), window)).toBe(false);
    expect(isDateWithinCurrentWeek("not-a-date", window)).toBe(false);
  });
});

describe("getWeeklyItemStatuses", () => {
  it("marks completed and missed items while leaving upcoming items unmarked", () => {
    const now = new Date(2026, 9, 28, 12);
    const window = getCurrentWeekWindow(now);
    const statuses = getWeeklyItemStatuses([
      { entryId: "done", date: new Date(2026, 9, 27, 9).toISOString(), status: "done" },
      { entryId: "missed", date: new Date(2026, 9, 27, 9).toISOString(), status: "due" },
      { entryId: "upcoming", date: new Date(2026, 9, 29, 9).toISOString(), status: "due" },
    ], window, now);

    expect(statuses).toEqual(new Map([
      ["done", "completed"],
      ["missed", "missed"],
    ]));
  });

  it("does not mark an overdue item from a previous week as missed", () => {
    const now = new Date(2026, 9, 28, 12);
    const window = getCurrentWeekWindow(now);
    const statuses = getWeeklyItemStatuses([
      { entryId: "old-overdue", date: new Date(2026, 9, 25, 9).toISOString(), status: "due" },
    ], window, now);

    expect(statuses.has("old-overdue")).toBe(false);
  });

  it("uses the latest status event for an item in the week", () => {
    const now = new Date(2026, 9, 28, 12);
    const window = getCurrentWeekWindow(now);
    const statuses = getWeeklyItemStatuses([
      { entryId: "task", date: new Date(2026, 9, 26, 9).toISOString(), status: "done" },
      { entryId: "task", date: new Date(2026, 9, 27, 9).toISOString(), status: "missed" },
    ], window, now);

    expect(statuses.get("task")).toBe("missed");
  });
});

describe("getWeeklyActivityCounts", () => {
  it("counts missed and scheduled activities within the current week", () => {
    const now = new Date(2026, 9, 28, 12);
    const window = getCurrentWeekWindow(now);
    const counts = getWeeklyActivityCounts([
      { entryId: "missed-task", date: new Date(2026, 9, 27, 9).toISOString(), status: "due" },
      { entryId: "missed-session", date: new Date(2026, 9, 26, 9).toISOString(), status: "missed" },
      { entryId: "today", date: new Date(2026, 9, 28, 9).toISOString(), status: "due" },
      { entryId: "upcoming", date: new Date(2026, 9, 29, 9).toISOString(), status: "due" },
      { entryId: "completed", date: new Date(2026, 9, 27, 9).toISOString(), status: "done" },
      { entryId: "previous-week", date: new Date(2026, 9, 25, 9).toISOString(), status: "due" },
    ], window, now);

    expect(counts).toEqual({ missed: 2, scheduled: 2 });
  });
});
