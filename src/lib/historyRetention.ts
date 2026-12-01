export type HistoryRetentionRecord = {
  id: string;
  entry_id: string;
  logged_date: string;
};

export type HistoryRetentionWarning = {
  id: string;
  entryId: string;
  loggedDate: string;
  deletionDate: string;
  daysUntilDeletion: number;
};

export function addCalendarMonths(value: string | Date, months: number): Date {
  const date = typeof value === "string" ? new Date(value) : new Date(value);
  if (!Number.isFinite(date.getTime())) return new Date(NaN);

  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const targetMonth = month + months;
  const target = new Date(Date.UTC(year, targetMonth, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  target.setUTCHours(date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds(), date.getMilliseconds());
  return target;
}

export function getHistoryRetentionWarnings(
  records: HistoryRetentionRecord[],
  protectedEntryIds: Set<string>,
  months: number,
  now: Date = new Date(),
  warningDays = 3
): HistoryRetentionWarning[] {
  if (!Number.isFinite(now.getTime()) || months <= 0) return [];

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  return records.flatMap((record) => {
    if (protectedEntryIds.has(record.entry_id)) return [];
    const loggedDate = new Date(record.logged_date);
    if (!Number.isFinite(loggedDate.getTime())) return [];

    const deletionDate = addCalendarMonths(loggedDate, months);
    if (!Number.isFinite(deletionDate.getTime())) return [];

    const deletionDay = new Date(deletionDate);
    deletionDay.setHours(0, 0, 0, 0);
    const daysUntilDeletion = Math.ceil((deletionDay.getTime() - today.getTime()) / 86_400_000);
    if (daysUntilDeletion < 0 || daysUntilDeletion > warningDays) return [];

    return [{
      id: record.id,
      entryId: record.entry_id,
      loggedDate: record.logged_date,
      deletionDate: deletionDate.toISOString(),
      daysUntilDeletion,
    }];
  });
}
