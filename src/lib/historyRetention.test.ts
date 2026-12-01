import { describe, expect, it } from "vitest";

import { addCalendarMonths, getHistoryRetentionWarnings } from "@/lib/historyRetention";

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
});
