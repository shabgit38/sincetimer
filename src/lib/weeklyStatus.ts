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

export interface WeeklyItemCounts {
  completed: number;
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

    const counts = countsByEntryId.get(activity.entryId) ?? { completed: 0, missed: 0, scheduled: 0 };
    counts.scheduled += 1;
    if (activity.status === "done") counts.completed += 1;
    if (activity.status === "missed" || (activity.status === "due" && date < today)) {
      counts.missed += 1;
    }
    countsByEntryId.set(activity.entryId, counts);
  });

  return countsByEntryId;
}
