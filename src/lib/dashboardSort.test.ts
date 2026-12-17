import { describe, expect, it } from "vitest";

import { sortDashboardEntries } from "./dashboardSort";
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

describe("sortDashboardEntries", () => {
  const entries = [
    makeEntry({ id: "later", title: "Later", area: "Work", created_at: "2026-12-17T12:00:00Z" }),
    makeEntry({ id: "earlier", title: "Earlier", area: "Home", created_at: "2026-12-16T12:00:00Z" }),
    makeEntry({
      id: "no-due",
      title: "No due",
      area: "Home",
      next_due_date: null,
      created_at: "2026-12-15T12:00:00Z",
    }),
  ];

  it("sorts newest entries first", () => {
    expect(sortDashboardEntries(entries, "created", () => null).map((entry) => entry.id)).toEqual([
      "later",
      "earlier",
      "no-due",
    ]);
  });

  it("sorts by area, then category and title", () => {
    expect(sortDashboardEntries(entries, "area", () => null).map((entry) => entry.id)).toEqual([
      "earlier",
      "no-due",
      "later",
    ]);
  });

  it("sorts earliest due items first and leaves undated items last", () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dueDates = new Map([
      ["later", tomorrow.toISOString()],
      ["earlier", yesterday.toISOString()],
    ]);

    expect(
      sortDashboardEntries(entries, "overdue", (entry) => dueDates.get(entry.id) ?? null)
        .map((entry) => entry.id)
    ).toEqual(["earlier", "later", "no-due"]);
  });
});
