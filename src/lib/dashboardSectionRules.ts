import { compareReadingEntries } from "@/lib/readingSort";
import { getVisibleReadingEntries } from "@/lib/readingItems";
import type { Entry } from "@/types/entry";

import { compareDashboardAreaCategoryTitle } from "./dashboardSort";

const READING_DASHBOARD_LIMIT = 5;

export function selectDashboardReadingEntries(entries: Entry[]): Entry[] {
  return getVisibleReadingEntries(entries)
    .filter((entry) => entry.metadata.reading_status !== "done")
    .sort(compareReadingEntries)
    .slice(0, READING_DASHBOARD_LIMIT);
}

export function sortUnscheduledDashboardEntries(
  entries: Entry[],
  latestLogDatesByEntryId: Record<string, string>
): Entry[] {
  return [...entries].sort((a, b) => {
    const aLastLoggedAt = Date.parse(latestLogDatesByEntryId[a.id] ?? "");
    const bLastLoggedAt = Date.parse(latestLogDatesByEntryId[b.id] ?? "");
    const aSortDate = Number.isFinite(aLastLoggedAt) ? aLastLoggedAt : Number.NEGATIVE_INFINITY;
    const bSortDate = Number.isFinite(bLastLoggedAt) ? bLastLoggedAt : Number.NEGATIVE_INFINITY;

    if (aSortDate !== bSortDate) return bSortDate - aSortDate;
    return compareDashboardAreaCategoryTitle(a, b);
  });
}
