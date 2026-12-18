import type { Entry } from "@/types/entry";

const PLAN_CATEGORIES = new Set(["learning", "habit", "practice", "plan"]);

export function normalizeEntryClassification(value: string) {
  return value.trim().toLocaleLowerCase().replace(/[_-]+/g, " ");
}

export function isPlanCategory(category: string) {
  return PLAN_CATEGORIES.has(normalizeEntryClassification(category));
}

export function isPlanEntry(entry: Entry) {
  if (entry.metadata.schedule_config && typeof entry.metadata.schedule_config === "object") return true;

  return isPlanCategory(entry.category);
}
