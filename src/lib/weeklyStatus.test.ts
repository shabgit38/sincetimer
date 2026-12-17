import { describe, expect, it } from "vitest";

import {
  getCurrentWeekWindow,
  getWeeklyItemCounts,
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

describe("getWeeklyItemCounts", () => {
  it("counts missed occurrences against all scheduled occurrences per item", () => {
    const now = new Date(2026, 9, 28, 12);
    const window = getCurrentWeekWindow(now);
    const counts = getWeeklyItemCounts([
      { entryId: "reading", date: new Date(2026, 9, 26, 9).toISOString(), status: "due" },
      { entryId: "reading", date: new Date(2026, 9, 27, 9).toISOString(), status: "due" },
      { entryId: "reading", date: new Date(2026, 9, 27, 10).toISOString(), status: "missed" },
      { entryId: "reading", date: new Date(2026, 9, 28, 9).toISOString(), status: "done" },
      { entryId: "reading", date: new Date(2026, 9, 29, 9).toISOString(), status: "due" },
      { entryId: "practice", date: new Date(2026, 9, 29, 9).toISOString(), status: "due" },
      { entryId: "practice", date: new Date(2026, 9, 30, 9).toISOString(), status: "due" },
      { entryId: "previous-week", date: new Date(2026, 9, 25, 9).toISOString(), status: "due" },
    ], window, now);

    expect(counts).toEqual(new Map([
      ["reading", { completed: 1, missed: 3, scheduled: 5 }],
      ["practice", { completed: 0, missed: 0, scheduled: 2 }],
    ]));
  });
});
