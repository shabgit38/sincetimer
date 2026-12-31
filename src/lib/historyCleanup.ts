import type { SupabaseClient } from '@supabase/supabase-js';
import { addCalendarMonths } from './historyRetention';

const PAGE_SIZE = 1000;
const DELETE_BATCH_SIZE = 100;
const WARNING_DAYS = 3;
const DAY_MS = 86_400_000;

type EntryFlags = { metadata: Record<string, unknown> | null };
type RetentionSetting = { user_id: string; value: number };
type RetentionLog = {
  id: string;
  entry_id: string;
  logged_date: string;
  entries: EntryFlags | EntryFlags[] | null;
};

export type DeletionWarning = { entryId: string; deletionDate: string; days: number };
export type HistoryCleanupResult = { deleted: number; warningsByUser: Map<string, DeletionWarning[]> };

// The API caps rows per request, so keep reading until a page comes back empty.
async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await fetchPage(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data || data.length === 0) return rows;
    rows.push(...(data as T[]));
  }
}

function startOfUtcDay(date: Date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function isProtected(log: RetentionLog) {
  const entry = Array.isArray(log.entries) ? log.entries[0] : log.entries;
  // Never delete a log whose entry could not be read.
  return !entry || entry.metadata?.keep_history_forever === true;
}

/**
 * Deletes expired logs for users who chose a retention period, with or without push notifications.
 * Users without a saved period keep their history. Needs a service-role client.
 */
export async function cleanUpExpiredHistory(
  supabase: SupabaseClient,
  now: Date = new Date()
): Promise<HistoryCleanupResult> {
  const today = startOfUtcDay(now);
  const warningsByUser = new Map<string, DeletionWarning[]>();
  let deleted = 0;

  const settings = await fetchAllRows<RetentionSetting>((from, to) =>
    supabase
      .from('settings')
      .select('user_id, value')
      .eq('key', 'history_months')
      .order('user_id')
      .range(from, to)
  );

  for (const { user_id: userId, value: months } of settings) {
    if (!Number.isInteger(months) || months <= 0) continue;

    // Slightly wider than needed (month lengths differ); exact dates are checked below.
    const candidateCutoff = new Date(addCalendarMonths(new Date(today), -months).getTime() + (WARNING_DAYS + 5) * DAY_MS);
    const logs = await fetchAllRows<RetentionLog>((from, to) =>
      supabase
        .from('entry_logs')
        .select('id, entry_id, logged_date, entries(metadata)')
        .eq('user_id', userId)
        .lt('logged_date', candidateCutoff.toISOString())
        .order('logged_date')
        .order('id')
        .range(from, to)
    );

    const expiredIds: string[] = [];
    const warnings: DeletionWarning[] = [];
    for (const log of logs) {
      if (isProtected(log)) continue;
      const deletionDate = addCalendarMonths(log.logged_date, months);
      if (!Number.isFinite(deletionDate.getTime())) continue;

      const days = (startOfUtcDay(deletionDate) - today) / DAY_MS;
      if (days < 0) expiredIds.push(log.id);
      else if (days <= WARNING_DAYS) {
        warnings.push({ entryId: log.entry_id, deletionDate: deletionDate.toISOString().slice(0, 10), days });
      }
    }
    if (warnings.length > 0) warningsByUser.set(userId, warnings);

    for (let index = 0; index < expiredIds.length; index += DELETE_BATCH_SIZE) {
      const batch = expiredIds.slice(index, index + DELETE_BATCH_SIZE);
      const { error } = await supabase.from('entry_logs').delete().eq('user_id', userId).in('id', batch);
      if (error) throw error;
      deleted += batch.length;
    }
  }

  return { deleted, warningsByUser };
}
