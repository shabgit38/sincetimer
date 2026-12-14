import { describe, expect, it } from "vitest";

import { compareReadingEntries } from "@/lib/readingSort";
import type { Entry } from "@/types/entry";

function createEntry(
  title: string,
  metadata: Record<string, unknown> = {}
): Entry {
  return {
    id: title,
    user_id: "user",
    title,
    area: "personal",
    category: "reading",
    entry_date: "2026-01-01",
    next_due_date: null,
    repeat_interval_days: null,
    metadata,
    price: null,
    notes: null,
    reminder_enabled: false,
    reminder_time: null,
    created_at: "2026-01-01",
    updated_at: "2026-01-01",
  };
}

describe("compareReadingEntries", () => {
  it("orders by status, priority, and then favorites", () => {
    const entries = [
      createEntry("To read favorite", { reading_status: "to_read", reading_priority: 1, favorite: true }),
      createEntry("Reading lower priority", { reading_status: "reading", reading_priority: 2 }),
      createEntry("Reading favorite", { reading_status: "reading", reading_priority: 1, favorite: true }),
      createEntry("Reading first priority", { reading_status: "reading", reading_priority: 1 }),
      createEntry("Done", { reading_status: "done", reading_priority: 1, favorite: true }),
      createEntry("To read", { reading_status: "to_read", reading_priority: 1 }),
    ];

    expect(entries.sort(compareReadingEntries).map((entry) => entry.title)).toEqual([
      "Reading favorite",
      "Reading first priority",
      "Reading lower priority",
      "To read favorite",
      "To read",
      "Done",
    ]);
  });

  it("places entries without a priority after prioritized entries", () => {
    const entries = [
      createEntry("No priority", { reading_status: "reading" }),
      createEntry("Priority 5", { reading_status: "reading", reading_priority: 5 }),
    ];

    expect(entries.sort(compareReadingEntries).map((entry) => entry.title)).toEqual([
      "Priority 5",
      "No priority",
    ]);
  });
});
