import { describe, expect, it } from "vitest";

import {
  addCalendarMonths,
  formatDeletionCountdown,
  getHistoryRetentionWarnings,
  groupRetentionWarningsByEntry,
} from "@/lib/historyRetention";

describe("history retention", () => {
  it("adds calendar months and clamps month-end dates", () => {
    expect(addCalendarMonths("2026-01-31T09:00:00.000Z", 1).toISOString()).toBe("2026-02-28T09:00:00.000Z");
  });

  it("warns only within the final three days and excludes protected entries", () => {
    const warnings = getHistoryRetentionWarnings(
      [
        { id: "soon", entry_id: "regular", logged_date: "2026-09-04T09:00:00.000Z" },
        { id: "protected", entry_id: "forever", logged_date: "2026-09-04T09:00:00.000Z" },
        { id: "future", entry_id: "regular", logged_date: "2026-10-01T09:00:00.000Z" },
      ],
      new Set(["forever"]),
      3,
      new Date("2026-12-01T09:00:00.000Z")
    );

    expect(warnings.map((warning) => warning.id)).toEqual(["soon"]);
  });

  it("includes records past retention that have not been deleted, unless protected", () => {
    const warnings = getHistoryRetentionWarnings(
      [
        { id: "overdue", entry_id: "regular", logged_date: "2026-08-30T12:00:00.000Z" },
        { id: "protected", entry_id: "forever", logged_date: "2026-08-30T12:00:00.000Z" },
      ],
      new Set(["forever"]),
      3,
      new Date("2026-12-02T12:00:00.000Z")
    );

    expect(warnings.map((warning) => [warning.id, warning.daysUntilDeletion])).toEqual([["overdue", -2]]);
  });

  it("groups warnings by entry with the soonest deletion first", () => {
    const warnings = getHistoryRetentionWarnings(
      [
        { id: "a-later", entry_id: "a", logged_date: "2026-09-04T09:00:00.000Z" },
        { id: "b", entry_id: "b", logged_date: "2026-09-03T09:00:00.000Z" },
        { id: "a-sooner", entry_id: "a", logged_date: "2026-09-02T09:00:00.000Z" },
      ],
      new Set(),
      3,
      new Date("2026-12-01T09:00:00.000Z")
    );

    expect(
      groupRetentionWarningsByEntry(warnings).map((group) => [group.entryId, group.warnings.map((warning) => warning.id)])
    ).toEqual([
      ["a", ["a-sooner", "a-later"]],
      ["b", ["b"]],
    ]);
  });

  it("describes the time left before deletion", () => {
    expect([-1, 0, 1, 2].map(formatDeletionCountdown)).toEqual([
      "Past retention, will be deleted at next cleanup",
      "Deletes today",
      "Deletes tomorrow",
      "Deletes in 2 days",
    ]);
  });
});
