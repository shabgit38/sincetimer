import { supabase } from './supabase';
import { canPauseEntry, getPauseUpdates, isEntryPaused } from './entryPause';
import {
  getBillingCycle,
  getLatestLoggedPrice,
  getNextSubscriptionDueDate,
  getSubscriptionRenewalType,
} from './subscriptions';
import { getNextRecurrenceDate, getRoutineRecurrenceConfig, toIsoDate } from '@/lib/recurrence';
import { createFreshListItems, formatListCycleNotes, getListItems } from '@/lib/listItems';
import { addCalendarMonths } from '@/lib/historyRetention';
import type { AppSetting, Entry, EntryOption, EntryPayload, HistoryItem } from '@/types/entry';
import { parseExpenseDefaults } from '@/finance/expenses/expenseData';
import type { ExpenseItem } from '@/finance/expenses/expenseTypes';
import { parseCorpusPlannerDefaults } from '@/finance/corpusPlannerDefaults';
import type { CorpusPlannerDefaults } from '@/finance/corpusPlannerDefaults';
import { getTaskStatusMetadata, isTaskEntry, type TaskStatus } from '@/lib/taskStatus';

const defaultAreaNames = ['home', 'work', 'personal', 'health'];
const defaultCategoryNames = [
  'routine',
  'task',
  'purchase',
  'subscription',
  'appointment',
  'health record',
  'Learning',
  'Habit',
  'Practice',
  'reading',
  'list',
];

const entriesSelect = `
  id,
  user_id,
  title,
  area,
  category,
  entry_date,
  next_due_date,
  repeat_interval_days,
  metadata,
  price,
  notes,
  reminder_enabled,
  reminder_time,
  created_at,
  updated_at
`;

const historySelect = `
  id,
  entry_id,
  user_id,
  logged_date,
  notes,
  price,
  currency,
  created_at
`;

async function requireUserId() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error('Please sign in before changing entries.');
  return data.user.id;
}

function normalizeOptionName(name: string) {
  return name.trim().replace(/\s+/g, ' ');
}

function normalizeCategory(value: string) {
  return value.trim().toLocaleLowerCase().replace(/[_-]+/g, ' ');
}

function isSubscriptionEntry(entry: Entry) {
  return normalizeCategory(entry.category) === 'subscription';
}

function isListEntry(entry: Entry) {
  return normalizeCategory(entry.category) === 'list';
}

function getNextDueDateForLog(entry: Entry, loggedAt: Date) {
  if (isEntryPaused(entry.metadata)) return entry.next_due_date;
  if (isSubscriptionEntry(entry)) {
    return getNextSubscriptionDueDate(
      entry.entry_date,
      getBillingCycle(entry.metadata.billing_cycle),
      getSubscriptionRenewalType(entry.metadata.subscription_type),
      loggedAt,
      { afterFromDate: true }
    )?.toISOString() ?? entry.next_due_date;
  }
  const recurrence = getRoutineRecurrenceConfig(entry.metadata, entry.repeat_interval_days, entry.next_due_date);
  return toIsoDate(recurrence ? getNextRecurrenceDate(loggedAt, recurrence) : null);
}

function getLatestLogDate(entry: Entry, history: HistoryItem[]) {
  return history.reduce((latest, record) => {
    const loggedDate = new Date(record.logged_date);
    return loggedDate > latest ? loggedDate : latest;
  }, new Date(entry.entry_date));
}

function hasHistoryForDate(history: HistoryItem[], date: Date) {
  const timestamp = date.getTime();
  return history.some((record) => new Date(record.logged_date).getTime() === timestamp);
}

function getDateKey(date: Date | string) {
  const parsed = typeof date === 'string' ? new Date(date) : date;
  return parsed.toISOString().slice(0, 10);
}

function hasHistoryForDay(history: HistoryItem[], date: Date) {
  const key = getDateKey(date);
  return history.some((record) => getDateKey(record.logged_date) === key);
}

function findHistoryForDay(history: HistoryItem[], date: Date) {
  const key = getDateKey(date);
  return history.find((record) => getDateKey(record.logged_date) === key) ?? null;
}

function getSubscriptionCompletedCount(entry: Entry, history: HistoryItem[], pendingLogDate?: Date) {
  const loggedDays = new Set<string>([getDateKey(entry.entry_date)]);
  history.forEach((record) => loggedDays.add(getDateKey(record.logged_date)));
  if (pendingLogDate) loggedDays.add(getDateKey(pendingLogDate));
  return loggedDays.size;
}

function getCompletedCountForLog(history: HistoryItem[], nextEntryDate: Date, pendingHistoryDate?: Date) {
  const loggedDays = new Set<string>([getDateKey(nextEntryDate)]);
  history.forEach((record) => loggedDays.add(getDateKey(record.logged_date)));
  if (pendingHistoryDate) loggedDays.add(getDateKey(pendingHistoryDate));
  return loggedDays.size;
}

function hasOptionNamed(options: EntryOption[], name: string, exceptId?: string) {
  const normalized = name.toLocaleLowerCase();
  return options.some(
    (option) => option.id !== exceptId && option.name.toLocaleLowerCase() === normalized
  );
}

async function getOptions(table: 'areas' | 'categories', defaults: string[]): Promise<EntryOption[]> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from(table)
    .select('id, user_id, name, created_at, updated_at')
    .order('created_at', { ascending: true });

  if (error) throw error;

  const existing = (data ?? []) as EntryOption[];
  const missingDefaults = defaults.filter(
    (name) => !existing.some((option) => option.name.toLocaleLowerCase() === name.toLocaleLowerCase())
  );
  if (existing.length > 0 && missingDefaults.length === 0) return existing;

  const now = new Date().toISOString();
  const { data: seeded, error: seedError } = await supabase
    .from(table)
    .insert((existing.length > 0 ? missingDefaults : defaults).map((name) => ({ user_id: userId, name, created_at: now, updated_at: now })))
    .select('id, user_id, name, created_at, updated_at')
    .order('created_at', { ascending: true });

  if (seedError) throw seedError;
  return [...existing, ...((seeded ?? []) as EntryOption[])].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

async function insertOption(table: 'areas' | 'categories', name: string): Promise<EntryOption> {
  const userId = await requireUserId();
  const normalizedName = normalizeOptionName(name);
  if (!normalizedName) throw new Error('Name is required.');

  const options = await getOptions(table, table === 'areas' ? defaultAreaNames : defaultCategoryNames);
  if (hasOptionNamed(options, normalizedName)) throw new Error('That name already exists.');

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from(table)
    .insert({ user_id: userId, name: normalizedName, created_at: now, updated_at: now })
    .select('id, user_id, name, created_at, updated_at')
    .single();

  if (error) throw error;
  return data as EntryOption;
}

async function renameOption(
  table: 'areas' | 'categories',
  entryColumn: 'area' | 'category',
  option: Pick<EntryOption, 'id' | 'name'>,
  nextName: string
): Promise<void> {
  const userId = await requireUserId();
  const normalizedName = normalizeOptionName(nextName);
  if (!normalizedName) throw new Error('Name is required.');
  if (normalizedName === option.name) return;

  const options = await getOptions(table, table === 'areas' ? defaultAreaNames : defaultCategoryNames);
  if (hasOptionNamed(options, normalizedName, option.id)) throw new Error('That name already exists.');

  const now = new Date().toISOString();
  const { error: optionError } = await supabase
    .from(table)
    .update({ name: normalizedName, updated_at: now })
    .eq('id', option.id)
    .eq('user_id', userId);

  if (optionError) throw optionError;

  const { error: entriesError } = await supabase
    .from('entries')
    .update({ [entryColumn]: normalizedName, updated_at: now })
    .eq('user_id', userId)
    .eq(entryColumn, option.name);

  if (entriesError) throw entriesError;
}

export async function getAreas(): Promise<EntryOption[]> {
  return getOptions('areas', defaultAreaNames);
}

export async function getCategories(): Promise<EntryOption[]> {
  return getOptions('categories', defaultCategoryNames);
}

export async function insertArea(name: string): Promise<EntryOption> {
  return insertOption('areas', name);
}

export async function insertCategory(name: string): Promise<EntryOption> {
  return insertOption('categories', name);
}

export async function renameArea(option: Pick<EntryOption, 'id' | 'name'>, nextName: string): Promise<void> {
  return renameOption('areas', 'area', option, nextName);
}

export async function renameCategory(option: Pick<EntryOption, 'id' | 'name'>, nextName: string): Promise<void> {
  return renameOption('categories', 'category', option, nextName);
}

export async function insertEntry(entry: EntryPayload): Promise<string> {
  const userId = await requireUserId();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('entries')
    .insert({ ...entry, user_id: userId, created_at: now, updated_at: now })
    .select('id')
    .single();

  if (error) throw error;
  return data.id as string;
}

export async function insertEntries(entries: EntryPayload[]): Promise<void> {
  if (entries.length === 0) return;
  const userId = await requireUserId();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('entries')
    .insert(entries.map((entry) => ({ ...entry, user_id: userId, created_at: now, updated_at: now })));

  if (error) throw error;
}

export async function deleteEntries(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from('entries').delete().in('id', ids);
  if (error) throw error;
}

export async function getAllEntries(): Promise<Entry[]> {
  const { data, error } = await supabase
    .from('entries')
    .select(entriesSelect)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as Entry[];
}

export async function getEntryById(id: string): Promise<Entry | null> {
  const { data, error } = await supabase
    .from('entries')
    .select(entriesSelect)
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  return (data as Entry | null) ?? null;
}

export async function updateEntry(id: string, updates: Partial<EntryPayload>): Promise<void> {
  const { error } = await supabase
    .from('entries')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', id);

  if (error) throw error;
}

export async function updateTaskStatus(entry: Entry, status: TaskStatus): Promise<Record<string, unknown>> {
  if (!isTaskEntry(entry)) throw new Error('Only task entries can be completed or reopened.');

  const metadata = getTaskStatusMetadata(entry.metadata, status);
  await updateEntry(entry.id, { metadata });
  return metadata;
}

export async function pauseEntry(entry: Entry): Promise<void> {
  if (!canPauseEntry(entry)) throw new Error('Only recurring routines and subscriptions can be paused.');
  if (isEntryPaused(entry.metadata)) throw new Error('This entry is already paused.');

  await updateEntry(entry.id, {
    metadata: { ...entry.metadata, paused_at: new Date().toISOString() },
  });
}

export async function resumeEntry(entry: Entry): Promise<void> {
  await updateEntry(entry.id, getPauseUpdates(entry, new Date()));
}

export async function deleteEntry(id: string): Promise<void> {
  const { error } = await supabase.from('entries').delete().eq('id', id);
  if (error) throw error;
}

export async function getHistoryForEntry(entryId: string): Promise<HistoryItem[]> {
  const { data, error } = await supabase
    .from('entry_logs')
    .select(historySelect)
    .eq('entry_id', entryId)
    .order('logged_date', { ascending: false });

  if (error) throw error;
  return (data ?? []) as HistoryItem[];
}

export async function getHistoryForEntries(entryIds: string[]): Promise<HistoryItem[]> {
  if (entryIds.length === 0) return [];

  const { data, error } = await supabase
    .from('entry_logs')
    .select(historySelect)
    .in('entry_id', entryIds)
    .order('logged_date', { ascending: false });

  if (error) throw error;
  return (data ?? []) as HistoryItem[];
}

export async function insertHistory(
  history: Pick<HistoryItem, 'entry_id' | 'logged_date' | 'notes'> &
    Partial<Pick<HistoryItem, 'price' | 'currency'>>
): Promise<string> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('entry_logs')
    .insert({ ...history, user_id: userId })
    .select('id')
    .single();

  if (error) throw error;
  return data.id as string;
}

export async function updateHistory(
  id: string,
  updates: Partial<Pick<HistoryItem, 'logged_date' | 'notes' | 'price' | 'currency'>>
): Promise<HistoryItem> {
  const { data, error } = await supabase
    .from('entry_logs')
    .update(updates)
    .eq('id', id)
    .select(historySelect)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error('No history record was updated. Check that you are signed in as the owner of this log.');
  return data as HistoryItem;
}

export async function deleteHistory(id: string): Promise<void> {
  const { error } = await supabase.from('entry_logs').delete().eq('id', id);
  if (error) throw error;
}

export async function logEntryAgain(
  entry: Entry,
  loggedAt: Date,
  options: Partial<Pick<HistoryItem, 'price' | 'currency'>> = {}
): Promise<void> {
  const history = await getHistoryForEntry(entry.id);
  const isSubscription = isSubscriptionEntry(entry);
  const isList = isListEntry(entry);
  const isPaused = isEntryPaused(entry.metadata);
  const latestLogDate = getLatestLogDate(entry, history);
  const shouldPromoteLog = loggedAt >= latestLogDate;
  const historyDate = isSubscription || isList ? loggedAt : shouldPromoteLog ? new Date(entry.entry_date) : loggedAt;
  const shouldInsertHistory = isSubscription
    ? !hasHistoryForDay(history, historyDate)
    : isList
      ? !hasHistoryForDay(history, historyDate)
      : (!shouldPromoteLog || historyDate.getTime() !== loggedAt.getTime()) && !hasHistoryForDate(history, historyDate);
  const nextEntryDate = isSubscription || isList || !shouldPromoteLog ? new Date(entry.entry_date) : loggedAt;
  const nextCompletedCount = isSubscription
    ? getSubscriptionCompletedCount(entry, history, shouldInsertHistory ? historyDate : undefined)
    : getCompletedCountForLog(history, nextEntryDate, shouldInsertHistory ? historyDate : undefined);

  const existingSubscriptionLog = isSubscription ? findHistoryForDay(history, historyDate) : null;
  const logPrice = typeof options.price === 'number' ? options.price : isSubscription ? getLatestLoggedPrice(history) ?? entry.price : null;
  const logCurrency = typeof options.currency === 'string' ? options.currency : isSubscription ? String(entry.metadata.currency ?? '') || null : null;
  const listItems = isList ? getListItems(entry.metadata) : [];
  const historyNotes = isList ? formatListCycleNotes(listItems) : '';
  const freshListItems = isList && shouldPromoteLog && shouldInsertHistory ? createFreshListItems(listItems) : null;

  if (shouldInsertHistory) {
    await insertHistory({
      entry_id: entry.id,
      logged_date: historyDate.toISOString(),
      notes: historyNotes,
      price: logPrice,
      currency: logCurrency,
    });
  } else if (existingSubscriptionLog) {
    await updateHistory(existingSubscriptionLog.id, {
      price: logPrice,
      currency: logCurrency,
    });
  }

  await updateEntry(entry.id, {
    ...(isSubscription
      ? {
          ...(!isPaused ? { next_due_date: getNextDueDateForLog(entry, loggedAt) } : {}),
        }
      : isList
      ? {
          entry_date: shouldPromoteLog ? loggedAt.toISOString() : entry.entry_date,
          ...(!isPaused && shouldInsertHistory ? { next_due_date: getNextDueDateForLog(entry, loggedAt) } : {}),
        }
      : shouldPromoteLog
      ? {
          entry_date: loggedAt.toISOString(),
          ...(!isPaused ? { next_due_date: getNextDueDateForLog(entry, loggedAt) } : {}),
        }
      : {}),
    metadata: {
      ...entry.metadata,
      completed_count: nextCompletedCount,
      ...(freshListItems ? { list_items: freshListItems } : {}),
    },
  });
}

export async function pruneOldHistory(months: number): Promise<void> {
  const userId = await requireUserId();
  const [{ data: entries, error: entriesError }, { data: logs, error: logsError }] = await Promise.all([
    supabase.from('entries').select('id, metadata').eq('user_id', userId),
    supabase.from('entry_logs').select('id, entry_id, logged_date').eq('user_id', userId),
  ]);
  if (entriesError) throw entriesError;
  if (logsError) throw logsError;

  const protectedEntryIds = new Set(
    (entries ?? [])
      .filter((entry) => (entry.metadata as Record<string, unknown> | null)?.keep_history_forever === true)
      .map((entry) => entry.id)
  );
  const now = new Date();
  const idsToDelete = (logs ?? [])
    .filter((log) => !protectedEntryIds.has(log.entry_id))
    .filter((log) => {
      const loggedDate = new Date(log.logged_date);
      const deletionDate = addCalendarMonths(loggedDate, months);
      const today = new Date(now);
      today.setHours(0, 0, 0, 0);
      deletionDate.setHours(0, 0, 0, 0);
      return deletionDate < today;
    })
    .map((log) => log.id);

  if (idsToDelete.length > 0) {
    const { error: deleteError } = await supabase
      .from('entry_logs')
      .delete()
      .in('id', idsToDelete);
    if (deleteError) throw deleteError;
  }

  const { error: settingsError } = await supabase
    .from('settings')
    .upsert({ user_id: userId, key: 'history_months', value: months });
  if (settingsError) throw settingsError;
}

/** Returns null until the user chooses a retention period; their history is then kept indefinitely. */
export async function getHistoryMonths(): Promise<number | null> {
  const { data, error } = await supabase
    .from('settings')
    .select('key, value')
    .eq('key', 'history_months')
    .maybeSingle();

  if (error) throw error;
  const record = data as AppSetting | null;
  return record?.value ?? null;
}

export async function getSavedExpenseDefaults(): Promise<ExpenseItem[] | null> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('expense_planner_defaults')
    .select('expenses')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data ? parseExpenseDefaults(data.expenses) : null;
}

export async function saveExpenseDefaults(expenses: readonly ExpenseItem[]): Promise<void> {
  const userId = await requireUserId();
  const validExpenses = parseExpenseDefaults(expenses);
  const { error } = await supabase
    .from('expense_planner_defaults')
    .upsert({
      user_id: userId,
      expenses: validExpenses,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });

  if (error) throw error;
}

export async function getSavedCorpusPlannerDefaults(): Promise<CorpusPlannerDefaults | null> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('corpus_planner_defaults')
    .select('planner')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data ? parseCorpusPlannerDefaults(data.planner) : null;
}

export async function saveCorpusPlannerDefaults(defaults: CorpusPlannerDefaults): Promise<void> {
  const userId = await requireUserId();
  const planner = parseCorpusPlannerDefaults(defaults);
  const { error } = await supabase
    .from('corpus_planner_defaults')
    .upsert({
      user_id: userId,
      planner,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });

  if (error) throw error;
}
