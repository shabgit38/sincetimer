import { describe, expect, it } from "vitest";

import { selectDashboardReadingEntries, sortUnscheduledDashboardEntries } from "./dashboardSectionRules";
import type { Entry } from "@/types/entry";

function makeEntry(overrides: Partial<Entry>): Entry {
  return {
    id: "entry",
    user_id: "user",
    title: "Entry",
    area: "Home",
    category: "Routine",
    entry_date: new Date().toISOString(),
    next_due_date: null,
    repeat_interval_days: null,
    metadata: {},
    price: null,
    notes: null,
    reminder_enabled: false,
    reminder_time: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

describe("dashboard section rules", () => {
  it("keeps Reading active-only, reading-sorted, and capped at five entries", () => {
    const entries = [
      makeEntry({ id: "todo-3", title: "Todo 3", category: "reading", metadata: { reading_priority: 3 } }),
      makeEntry({ id: "done", title: "Done", category: "reading", metadata: { reading_status: "done" } }),
      makeEntry({ id: "reading", title: "Reading", category: "reading", metadata: { reading_status: "reading" } }),
      makeEntry({ id: "todo-5", title: "Todo 5", category: "reading", metadata: { reading_priority: 5 } }),
      makeEntry({ id: "todo-1", title: "Todo 1", category: "reading", metadata: { reading_priority: 1 } }),
      makeEntry({ id: "todo-2", title: "Todo 2", category: "reading", metadata: { reading_priority: 2 } }),
      makeEntry({ id: "todo-4", title: "Todo 4", category: "reading", metadata: { reading_priority: 4 } }),
    ];

    expect(selectDashboardReadingEntries(entries).map((entry) => entry.id)).toEqual([
      "reading",
      "todo-1",
      "todo-2",
      "todo-3",
      "todo-4",
    ]);
  });

  it("hides archived source lists while keeping their split reading items visible", () => {
    const entries = [
      makeEntry({
        id: "archive",
        title: "Original list",
        category: "reading",
        metadata: { reading_status: "reading", reading_archived: true },
      }),
      makeEntry({
        id: "split-book",
        title: "Book",
        category: "reading",
        metadata: { reading_status: "reading", reading_migration_source_group_id: "archive" },
      }),
    ];

    expect(selectDashboardReadingEntries(entries).map((entry) => entry.id)).toEqual(["split-book"]);
  });

  it("keeps Unscheduled ordered by latest log, then area/category/title", () => {
    const entries = [
      makeEntry({ id: "missing-log", area: "A", title: "Missing log" }),
      makeEntry({ id: "older", area: "A", title: "Older" }),
      makeEntry({ id: "newest", area: "Z", title: "Newest" }),
      makeEntry({ id: "tie-b", area: "B", title: "Tie B" }),
      makeEntry({ id: "tie-a", area: "A", title: "Tie A" }),
    ];
    const latestLogDates = {
      older: "2026-12-15T12:00:00Z",
      newest: "2026-12-17T12:00:00Z",
      "tie-b": "2026-12-16T12:00:00Z",
      "tie-a": "2026-12-16T12:00:00Z",
    };

    expect(sortUnscheduledDashboardEntries(entries, latestLogDates).map((entry) => entry.id)).toEqual([
      "newest",
      "tie-a",
      "tie-b",
      "older",
      "missing-log",
    ]);
  });
});
