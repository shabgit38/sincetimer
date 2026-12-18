import { getReadingBooks } from "@/lib/readingBooks";
import type { Entry, EntryPayload } from "@/types/entry";

export const readingTypes = [
  { value: "book", label: "Book" },
  { value: "article", label: "Article" },
  { value: "blog", label: "Blog post" },
  { value: "other", label: "Other" },
] as const;

export type ReadingType = string;

export type ReadingTypeGroup = {
  type: ReadingType;
  entries: Entry[];
};

export function getReadingType(
  metadata: Record<string, unknown>,
  fallback: ReadingType = "other"
): ReadingType {
  const value = metadata.reading_type;
  const option = typeof value === "string"
    ? readingTypes.find((readingType) => readingType.value === value)
    : undefined;
  if (option) return option.value;
  if (typeof value === "string" && value.trim()) return value.trim();
  return fallback;
}

export function getReadingTypeLabel(type: ReadingType) {
  return readingTypes.find((option) => option.value === type)?.label ?? type;
}

export function getCustomReadingTypes(entries: Entry[]) {
  const presetTypes = new Set(readingTypes.map((option) => option.value.toLocaleLowerCase()));
  const typeNames = new Map<string, string>();

  entries.forEach((entry) => {
    const type = entry.metadata.reading_type;
    if (typeof type !== "string" || !type.trim()) return;
    const trimmedType = type.trim();
    const normalizedType = trimmedType.toLocaleLowerCase();
    if (!presetTypes.has(normalizedType) && !typeNames.has(normalizedType)) {
      typeNames.set(normalizedType, trimmedType);
    }
  });

  return [...typeNames.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export function groupReadingEntriesByType(entries: Entry[]): ReadingTypeGroup[] {
  const groups = new Map<string, ReadingTypeGroup>();

  entries.forEach((entry) => {
    const type = getReadingType(entry.metadata, getReadingBooks(entry).length > 0 ? "book" : "other");
    const key = type.trim().toLocaleLowerCase();
    const group = groups.get(key);
    if (group) {
      group.entries.push(entry);
    } else {
      groups.set(key, { type, entries: [entry] });
    }
  });

  return [...groups.values()];
}

export function isArchivedReadingGroup(entry: Entry) {
  return entry.metadata.reading_archived === true;
}

export function getArchivedReadingGroups(entries: Entry[]) {
  return entries.filter(isArchivedReadingGroup);
}

export function getVisibleReadingEntries(entries: Entry[]) {
  const archivedGroupIds = new Set(
    entries.filter(isArchivedReadingGroup).map((entry) => entry.id)
  );
  const existingEntryIds = new Set(entries.map((entry) => entry.id));

  return entries.filter((entry) => {
    if (isArchivedReadingGroup(entry)) return false;
    const sourceGroupId = entry.metadata.reading_migration_source_group_id;
    return typeof sourceGroupId !== "string" ||
      archivedGroupIds.has(sourceGroupId) ||
      !existingEntryIds.has(sourceGroupId);
  });
}

export function createReadingBookEntryPayloads(group: Entry): EntryPayload[] {
  const books = getReadingBooks(group);
  const startedDate =
    typeof group.metadata.reading_started_date === "string"
      ? group.metadata.reading_started_date
      : null;
  const completedDate =
    typeof group.metadata.reading_completed_date === "string"
      ? group.metadata.reading_completed_date
      : null;

  return books.map((book, index) => {
    const metadata = { ...group.metadata };
    delete metadata.reading_books;
    delete metadata.reading_selected_book_id;
    delete metadata.reading_archived;
    delete metadata.reading_archived_at;
    delete metadata.reading_split_item_count;
    metadata.reading_type = "book";
    metadata.reading_status = book.status;
    metadata.reading_started_date = book.status === "reading" ? startedDate : null;
    metadata.reading_completed_date =
      book.status === "done" && group.metadata.reading_status === "done" ? completedDate : null;
    metadata.reading_migration_source_group_id = group.id;
    metadata.reading_migration_source_book_id = book.id;
    metadata.reading_migration_source_book_index = index;

    return {
      title: book.title,
      area: group.area,
      category: group.category,
      entry_date: group.entry_date,
      next_due_date: group.next_due_date,
      repeat_interval_days: group.repeat_interval_days,
      metadata,
      price: group.price,
      notes: group.notes,
      reminder_enabled: group.reminder_enabled,
      reminder_time: group.reminder_time,
    };
  });
}
