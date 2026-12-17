import { computeTimeSummary } from "@/lib/timeUtils";
import type { Entry } from "@/types/entry";

export type DashboardSortOption = "created" | "overdue" | "area";

export function compareDashboardAreaCategoryTitle(a: Entry, b: Entry) {
  return (
    a.area.localeCompare(b.area) ||
    a.category.localeCompare(b.category) ||
    a.title.localeCompare(b.title)
  );
}

export function sortDashboardEntries(
  entries: Entry[],
  sortOption: DashboardSortOption,
  getDueDate: (entry: Entry) => string | null
): Entry[] {
  if (sortOption === "area") {
    return [...entries].sort(compareDashboardAreaCategoryTitle);
  }

  if (sortOption === "overdue") {
    return [...entries].sort((a, b) => {
      const aDueDate = getDueDate(a);
      const bDueDate = getDueDate(b);
      const aDue = aDueDate
        ? computeTimeSummary(a.entry_date, aDueDate).nextDueIn ?? Number.POSITIVE_INFINITY
        : Number.POSITIVE_INFINITY;
      const bDue = bDueDate
        ? computeTimeSummary(b.entry_date, bDueDate).nextDueIn ?? Number.POSITIVE_INFINITY
        : Number.POSITIVE_INFINITY;

      if (aDue !== bDue) return aDue - bDue;
      return compareDashboardAreaCategoryTitle(a, b);
    });
  }

  return [...entries].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}
