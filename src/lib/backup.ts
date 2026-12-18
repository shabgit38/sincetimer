import { supabase } from './supabase';

const backupVersion = 2;
const legacyBackupVersion = 1;
const plannerDefaultsTables = ['expense_planner_defaults', 'corpus_planner_defaults'] as const;
const backupTables = [
  'entries',
  'entry_logs',
  'plan_sessions',
  'areas',
  'categories',
  'settings',
  ...plannerDefaultsTables,
] as const;

type BackupTable = (typeof backupTables)[number];
type JsonRecord = Record<string, unknown>;

export type BackupFormat = 'json' | 'xlsx';
export type RestoreMode = 'merge' | 'replace';

export interface AppBackup {
  meta: {
    app: 'sincetimer';
    version: number;
    exported_at: string;
    counts: Record<BackupTable, number>;
  };
  data: Record<BackupTable, JsonRecord[]>;
}

export interface RestoreResult {
  counts: Record<BackupTable, number>;
}

async function requireUserId() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error('Please sign in before exporting or importing backups.');
  return data.user.id;
}

function emptyBackupData(): Record<BackupTable, JsonRecord[]> {
  return {
    entries: [],
    entry_logs: [],
    plan_sessions: [],
    areas: [],
    categories: [],
    settings: [],
    expense_planner_defaults: [],
    corpus_planner_defaults: [],
  };
}

function isPlannerDefaultsTable(table: BackupTable) {
  return plannerDefaultsTables.some((plannerTable) => plannerTable === table);
}

function normalizeRecordForExport(record: JsonRecord) {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [
      key,
      value && typeof value === 'object' ? JSON.stringify(value) : value,
    ])
  );
}

function normalizeRecordForImport(record: JsonRecord) {
  const next = { ...record };
  ['metadata', 'subscription', 'expenses', 'planner'].forEach((key) => {
    const value = next[key];
    if (typeof value !== 'string' || !value.trim()) return;
    try {
      next[key] = JSON.parse(value);
    } catch {
      throw new Error(`Invalid JSON in ${key}.`);
    }
  });
  return next;
}

function getBackupFilename(extension: BackupFormat) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return `sincetimer-backup-${stamp}.${extension}`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function validateBackup(value: unknown): AppBackup {
  if (!value || typeof value !== 'object') throw new Error('Backup file is not valid.');
  const backup = value as Partial<AppBackup>;
  const meta = backup.meta;
  if (!meta || meta.app !== 'sincetimer') throw new Error('This is not a sincetimer backup.');
  if (meta.version !== legacyBackupVersion && meta.version !== backupVersion) {
    throw new Error('Unsupported backup version.');
  }
  if (!backup.data || typeof backup.data !== 'object') throw new Error('Backup data is missing.');

  const data = emptyBackupData();
  backupTables.forEach((table) => {
    const rows = backup.data?.[table];
    if (!Array.isArray(rows)) {
      if (meta.version === legacyBackupVersion && isPlannerDefaultsTable(table)) {
        return;
      }
      throw new Error(`Backup is missing ${table}.`);
    }
    data[table] = rows.map((row) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new Error(`Backup has an invalid row in ${table}.`);
      }
      return normalizeRecordForImport(row as JsonRecord);
    });
  });

  const counts = Object.fromEntries(backupTables.map((table) => [table, data[table].length])) as Record<
    BackupTable,
    number
  >;

  return {
    meta: {
      app: 'sincetimer',
      version: meta.version,
      exported_at: meta.exported_at,
      counts,
    },
    data,
  };
}

async function selectTable(table: BackupTable) {
  const { data, error } = await supabase.from(table).select('*');
  if (error) throw error;
  return (data ?? []) as JsonRecord[];
}

export async function createBackup(): Promise<AppBackup> {
  await requireUserId();
  const rows = await Promise.all(backupTables.map((table) => selectTable(table)));
  const data = emptyBackupData();
  const counts = {} as Record<BackupTable, number>;

  backupTables.forEach((table, index) => {
    data[table] = rows[index];
    counts[table] = rows[index].length;
  });

  return {
    meta: {
      app: 'sincetimer',
      version: backupVersion,
      exported_at: new Date().toISOString(),
      counts,
    },
    data,
  };
}

export function downloadJsonBackup(backup: AppBackup) {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  downloadBlob(blob, getBackupFilename('json'));
}

export async function downloadExcelBackup(backup: AppBackup): Promise<void> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();
  const summaryRows = [
    { key: 'app', value: backup.meta.app },
    { key: 'version', value: backup.meta.version },
    { key: 'exported_at', value: backup.meta.exported_at },
    ...backupTables.map((table) => ({ key: `${table}_count`, value: backup.meta.counts[table] })),
  ];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summaryRows), '_meta');

  backupTables.forEach((table) => {
    const rows = backup.data[table].map(normalizeRecordForExport);
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), table);
  });

  const bytes = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  downloadBlob(
    new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    getBackupFilename('xlsx')
  );
}

export async function readBackupFile(file: File): Promise<AppBackup> {
  if (file.name.toLocaleLowerCase().endsWith('.json')) {
    return validateBackup(JSON.parse(await file.text()));
  }

  if (!file.name.toLocaleLowerCase().endsWith('.xlsx')) {
    throw new Error('Choose a .json or .xlsx backup file.');
  }

  const XLSX = await import('xlsx');
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const metaSheet = workbook.Sheets._meta;
  if (!metaSheet) throw new Error('Excel backup is missing _meta.');
  const metadataRows = XLSX.utils.sheet_to_json<{ key?: unknown; value?: unknown }>(metaSheet);
  const metadata = new Map(
    metadataRows
      .filter((row) => typeof row.key === 'string')
      .map((row) => [row.key as string, row.value])
  );
  const version = Number(metadata.get('version'));
  if (metadata.get('app') !== 'sincetimer') throw new Error('This is not a sincetimer backup.');
  if (version !== legacyBackupVersion && version !== backupVersion) {
    throw new Error('Unsupported backup version.');
  }

  const data = emptyBackupData();
  backupTables.forEach((table) => {
    if (!workbook.SheetNames.includes(table)) {
      if (version === legacyBackupVersion && isPlannerDefaultsTable(table)) {
        return;
      }
      throw new Error(`Excel backup is missing ${table}.`);
    }
    data[table] = XLSX.utils.sheet_to_json<JsonRecord>(workbook.Sheets[table], { defval: null });
  });

  return validateBackup({
    meta: {
      app: 'sincetimer',
      version,
      exported_at: String(metadata.get('exported_at') ?? ''),
      counts: Object.fromEntries(backupTables.map((table) => [table, data[table].length])),
    },
    data,
  });
}

export async function restoreBackup(backup: AppBackup, mode: RestoreMode): Promise<RestoreResult> {
  await requireUserId();
  const validBackup = validateBackup(backup);
  const { error } = await supabase.rpc('restore_app_backup', {
    p_mode: mode,
    p_data: validBackup.data,
    p_restore_planner_defaults: validBackup.meta.version >= backupVersion,
  });
  if (error) throw error;

  return { counts: validBackup.meta.counts };
}

export function getBackupSummary(backup: AppBackup) {
  return backupTables.map((table) => `${table}: ${backup.data[table].length}`).join(', ');
}
