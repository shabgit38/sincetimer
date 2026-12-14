import { describe, expect, it } from "vitest";

import { getReadingBooks, parseBookTitlesFromNotes } from "@/lib/readingBooks";
import type { Entry } from "@/types/entry";

describe("parseBookTitlesFromNotes", () => {
  it("uses each non-empty line as a title and strips common list markers", () => {
    expect(parseBookTitlesFromNotes("Books to read:\n- Dune\n2. Foundation\n• Hyperion\n\n")).toEqual([
      "Books to read:",
      "Dune",
      "Foundation",
      "Hyperion",
    ]);
  });

  it("does not split titles containing commas", () => {
    expect(parseBookTitlesFromNotes("The, Book\nAnother book")).toEqual([
      "The, Book",
      "Another book",
    ]);
  });
});

describe("getReadingBooks", () => {
  it("ignores malformed items and normalizes unknown statuses", () => {
    const entry = {
      id: "entry",
      user_id: "user",
      title: "Book list",
      area: "personal",
      category: "reading",
      entry_date: "2026-01-01",
      next_due_date: null,
      repeat_interval_days: null,
      metadata: {
        reading_books: [
          { id: "valid", title: "Dune", status: "reading" },
          { id: "unknown", title: "Foundation", status: "paused" },
          { id: 3, title: "Invalid", status: "to_read" },
        ],
      },
      price: null,
      notes: null,
      reminder_enabled: false,
      reminder_time: null,
      created_at: "2026-01-01",
      updated_at: "2026-01-01",
    } satisfies Entry;

    expect(getReadingBooks(entry)).toEqual([
      { id: "valid", title: "Dune", status: "reading" },
      { id: "unknown", title: "Foundation", status: "to_read" },
    ]);
  });
});
