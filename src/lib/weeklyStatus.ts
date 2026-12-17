export interface CurrentWeekWindow {
  start: Date;
  end: Date;
}

export type WeeklyActivityStatus = "done" | "missed" | "due";

export interface WeeklyActivity {
  entryId: string;
  date: string;
  status: WeeklyActivityStatus;
}

export type WeeklyItemStatus = "completed" | "missed";

export interface WeeklyItemCounts {
  missed: number;
  scheduled: number;
}

export function getCurrentWeekWindow(now: Date): CurrentWeekWindow {
  const day = now.getDay();

  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((day + 6) % 7));

  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  end.setHours(23, 59, 59, 999);

  return { start, end };
}

export function isDateWithinCurrentWeek(value: string, window: CurrentWeekWindow): boolean {
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date >= window.start && date <= window.end;
}

export function getWeeklyItemStatuses(
  activities: WeeklyActivity[],
  window: CurrentWeekWindow,
  now: Date
): Map<string, WeeklyItemStatus> {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const latestActivityByEntryId = new Map<string, { date: Date; status: WeeklyItemStatus }>();

  activities.forEach((activity) => {
    const date = new Date(activity.date);
    if (Number.isNaN(date.getTime()) || date < window.start || date > window.end) return;

    const status: WeeklyItemStatus | null =
      activity.status === "done"
        ? "completed"
        : activity.status === "missed" || (activity.status === "due" && date < today)
          ? "missed"
          : null;
    if (!status) return;

    const latest = latestActivityByEntryId.get(activity.entryId);
    if (!latest || date > latest.date) {
      latestActivityByEntryId.set(activity.entryId, { date, status });
    }
  });

  return new Map(
    [...latestActivityByEntryId].map(([entryId, activity]) => [entryId, activity.status])
  );
}

export function getWeeklyItemCounts(
  activities: WeeklyActivity[],
  window: CurrentWeekWindow,
  now: Date
): Map<string, WeeklyItemCounts> {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const countsByEntryId = new Map<string, WeeklyItemCounts>();

  activities.forEach((activity) => {
    const date = new Date(activity.date);
    if (Number.isNaN(date.getTime()) || date < window.start || date > window.end) return;

    const counts = countsByEntryId.get(activity.entryId) ?? { missed: 0, scheduled: 0 };
    counts.scheduled += 1;
    if (activity.status === "missed" || (activity.status === "due" && date < today)) counts.missed += 1;
    countsByEntryId.set(activity.entryId, counts);
  });

  return countsByEntryId;
}
