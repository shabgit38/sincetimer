import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';

const { mockGetUser, mockFrom, mockRpc } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockFrom: vi.fn(),
  mockRpc: vi.fn(),
}));

vi.mock('./supabase', () => ({
  supabase: {
    auth: { getUser: mockGetUser },
    from: mockFrom,
    rpc: mockRpc,
  },
}));

import { createBackup, readBackupFile, restoreBackup, validateBackup } from './backup';

function makeBackup(version: 1 | 2) {
  const data = {
    entries: [],
    entry_logs: [],
    plan_sessions: [],
    areas: [],
    categories: [],
    settings: [],
  };

  return {
    meta: {
      app: 'sincetimer',
      version,
      exported_at: '2026-01-01T00:00:00.000Z',
      counts: {},
    },
    data: version === 1
      ? data
      : {
          ...data,
          expense_planner_defaults: [
            { user_id: 'old-user', expenses: '[{"name":"Rent"}]', updated_at: '2026-01-01T00:00:00.000Z' },
          ],
          corpus_planner_defaults: [
            { user_id: 'old-user', planner: '{"inputs":{"monthlySip":5000},"lumpsumOverrides":{}}' },
          ],
        },
  };
}

function makeExcelBackup(version: 1 | 2): File {
  const workbook = XLSX.utils.book_new();
  const metadataRows = [
    { key: 'app', value: 'sincetimer' },
    { key: 'version', value: version },
    { key: 'exported_at', value: '2026-01-01T00:00:00.000Z' },
  ];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(metadataRows), '_meta');

  const tables = makeBackup(version).data;
  for (const [table, rows] of Object.entries(tables)) {
    if (version === 1 && (table === 'expense_planner_defaults' || table === 'corpus_planner_defaults')) continue;
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(rows as Record<string, unknown>[]),
      table
    );
  }

  const bytes = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return {
    name: 'sincetimer-backup.xlsx',
    arrayBuffer: async () => bytes,
  } as File;
}

describe('app backups', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'current-user' } },
      error: null,
    });
    mockRpc.mockResolvedValue({ data: null, error: null });
  });

  it('keeps legacy version 1 backups restorable without planner defaults', () => {
    const backup = validateBackup(makeBackup(1));

    expect(backup.meta.version).toBe(1);
    expect(backup.data.expense_planner_defaults).toEqual([]);
    expect(backup.data.corpus_planner_defaults).toEqual([]);
    expect(backup.meta.counts.expense_planner_defaults).toBe(0);
  });

  it('decodes saved finance defaults from version 2 backup rows', () => {
    const backup = validateBackup(makeBackup(2));

    expect(backup.data.expense_planner_defaults[0].expenses).toEqual([{ name: 'Rent' }]);
    expect(backup.data.corpus_planner_defaults[0].planner).toEqual({
      inputs: { monthlySip: 5000 },
      lumpsumOverrides: {},
    });
  });

  it('reads legacy and current Excel backup formats', async () => {
    const legacy = await readBackupFile(makeExcelBackup(1));
    const current = await readBackupFile(makeExcelBackup(2));

    expect(legacy.meta.version).toBe(1);
    expect(legacy.data.expense_planner_defaults).toEqual([]);
    expect(current.meta.version).toBe(2);
    expect(current.data.expense_planner_defaults[0].expenses).toEqual([{ name: 'Rent' }]);
  });

  it('exports saved defaults and uses one atomic RPC for restore', async () => {
    mockFrom.mockImplementation((table: string) => ({
      select: async () => ({
        data: table === 'expense_planner_defaults'
          ? [{ user_id: 'current-user', expenses: [{ name: 'Rent' }] }]
          : table === 'corpus_planner_defaults'
            ? [{ user_id: 'current-user', planner: { inputs: { monthlySip: 5000 }, lumpsumOverrides: {} } }]
            : [],
        error: null,
      }),
    }));

    const exported = await createBackup();
    expect(exported.data.expense_planner_defaults).toHaveLength(1);
    expect(exported.data.corpus_planner_defaults).toHaveLength(1);

    await restoreBackup(validateBackup(makeBackup(2)), 'replace');
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith('restore_app_backup', expect.objectContaining({
      p_mode: 'replace',
      p_restore_planner_defaults: true,
    }));
  });

  it('does not replace planner defaults when restoring a legacy backup', async () => {
    await restoreBackup(validateBackup(makeBackup(1)), 'replace');

    expect(mockRpc).toHaveBeenCalledWith('restore_app_backup', expect.objectContaining({
      p_mode: 'replace',
      p_restore_planner_defaults: false,
    }));
  });

  it('reports an RPC failure instead of returning restore success', async () => {
    mockRpc.mockResolvedValue({ data: null, error: new Error('transaction failed') });

    await expect(restoreBackup(validateBackup(makeBackup(2)), 'replace')).rejects.toThrow('transaction failed');
  });
});
