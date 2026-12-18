import { describe, expect, it } from "vitest";

import {
  createReadingBookEntryPayloads,
  getArchivedReadingGroups,
  getCustomReadingTypes,
  getReadingType,
  getVisibleReadingEntries,
  groupReadingEntriesByType,
} from "@/lib/readingItems";
import type { Entry } from "@/types/entry";

function createEntry(metadata: Record<string, unknown> = {}): Entry {
  return {
    id: "group-1",
    user_id: "user-1",
    title: "Books about finance",
    area: "Personal",
    category: "Reading",
    entry_date: "2026-01-01T00:00:00.000Z",
    next_due_date: null,
    repeat_interval_days: null,
    metadata,
    price: null,
    notes: "Original list notes",
    reminder_enabled: false,
    reminder_time: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

describe("reading item migration helpers", () => {
  it("creates one book entry per nested book while retaining statuses and source data", () => {
    const group = createEntry({
      reading_topic: "Finance",
      reading_url: "https://example.com/list",
      reading_status: "reading",
      reading_started_date: "2026-01-02T00:00:00.000Z",
      reading_selected_book_id: "book-1",
      reading_books: [
        { id: "book-1", title: "Book One", status: "reading" },
        { id: "book-2", title: "Book Two", status: "done" },
      ],
    });

    const payloads = createReadingBookEntryPayloads(group);

    expect(payloads).toHaveLength(2);
    expect(payloads.map((payload) => payload.title)).toEqual(["Book One", "Book Two"]);
    expect(payloads.map((payload) => payload.metadata.reading_status)).toEqual(["reading", "done"]);
    expect(payloads.map((payload) => payload.metadata.reading_type)).toEqual(["book", "book"]);
    expect(payloads[0].metadata.reading_started_date).toBe("2026-01-02T00:00:00.000Z");
    expect(payloads[1].metadata.reading_started_date).toBeNull();
    expect(payloads[0].metadata.reading_migration_source_group_id).toBe(group.id);
    expect(payloads[1].metadata.reading_migration_source_book_index).toBe(1);
    expect(payloads[0].metadata.reading_books).toBeUndefined();
    expect(payloads[0].notes).toBe(group.notes);
    expect(group.metadata.reading_books).toHaveLength(2);
  });

  it("keeps legacy groups hidden until archived and then exposes their split items", () => {
    const group = createEntry({
      reading_books: [{ id: "book-1", title: "Book One", status: "to_read" }],
    });
    const child = createEntry({
      reading_migration_source_group_id: group.id,
      reading_migration_source_book_id: "book-1",
      reading_migration_source_book_index: 0,
    });
    child.id = "book-entry";
    const other = createEntry();
    other.id = "other-entry";

    expect(getVisibleReadingEntries([group, child, other]).map((entry) => entry.id)).toEqual(["group-1", "other-entry"]);

    group.metadata.reading_archived = true;
    expect(getArchivedReadingGroups([group])).toEqual([group]);
    expect(getVisibleReadingEntries([group, child, other]).map((entry) => entry.id)).toEqual(["book-entry", "other-entry"]);
    expect(getVisibleReadingEntries([child, other]).map((entry) => entry.id)).toEqual(["book-entry", "other-entry"]);
  });

  it("uses the stored reading type and marks unset legacy types as Other", () => {
    expect(getReadingType({ reading_type: "article" })).toBe("article");
    expect(getReadingType({ reading_type: "Podcast" })).toBe("Podcast");
    expect(getReadingType({})).toBe("other");
  });

  it("offers previously used custom types as suggestions without duplicating presets", () => {
    const entries = [
      createEntry({ reading_type: "Podcast" }),
      createEntry({ reading_type: " podcast " }),
      createEntry({ reading_type: "book" }),
      createEntry({ reading_type: "Newsletter" }),
    ];

    expect(getCustomReadingTypes(entries)).toEqual(["Newsletter", "Podcast"]);
  });

  it("groups items by type while retaining the input order within each type", () => {
    const entries = [
      createEntry({ reading_type: "article", reading_priority: 1 }),
      createEntry({ reading_type: "book", reading_priority: 2 }),
      createEntry({ reading_type: "article", reading_priority: 3 }),
    ];
    entries[0].id = "article-1";
    entries[1].id = "book";
    entries[2].id = "article-2";

    expect(groupReadingEntriesByType(entries).map((group) => [
      group.type,
      group.entries.map((entry) => entry.id),
    ])).toEqual([
      ["article", ["article-1", "article-2"]],
      ["book", ["book"]],
    ]);
  });
});
