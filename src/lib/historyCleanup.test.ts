import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { cleanUpExpiredHistory } from "@/lib/historyCleanup";

type Row = Record<string, unknown>;

// In-memory stand-in that caps every response, as the real API does.
function createFakeSupabase(tables: Record<string, Row[]>, maxRows = 2) {
  const from = (table: string) => {
    let filters: Array<(row: Row) => boolean> = [];
    let range: [number, number] = [0, Number.MAX_SAFE_INTEGER];
    let deleting = false;
    const add = (filter: (row: Row) => boolean) => {
      filters = [...filters, filter];
      return query;
    };
    const query = {
      select: () => query,
      order: () => query,
      eq: (key: string, value: unknown) => add((row) => row[key] === value),
      lt: (key: string, value: string) => add((row) => String(row[key]) < value),
      in: (key: string, values: unknown[]) => add((row) => values.includes(row[key])),
      range: (start: number, end: number) => {
        range = [start, end];
        return query;
      },
      delete: () => {
        deleting = true;
        return query;
      },
      then: (resolve: (result: { data: Row[]; error: null }) => unknown) => {
        const matches = tables[table].filter((row) => filters.every((filter) => filter(row)));
        if (deleting) tables[table] = tables[table].filter((row) => !matches.includes(row));
        const data = matches.slice(range[0], Math.min(range[1] + 1, range[0] + maxRows));
        return Promise.resolve({ data, error: null }).then(resolve);
      },
    };
    return query;
  };
  return { from } as unknown as SupabaseClient;
}

const now = new Date("2026-12-31T23:30:00.000Z");
const log = (id: string, userId: string, date: string, entries: unknown = { metadata: {} }): Row => ({
  id,
  entry_id: `entry-${id}`,
  user_id: userId,
  logged_date: `${date}T12:00:00.000Z`,
  entries,
});
const setting = (userId: string, value: number): Row => ({ user_id: userId, key: "history_months", value });

describe("cleanUpExpiredHistory", () => {
  it("deletes only for users who chose a period, using each user's own period", async () => {
    const tables = {
      settings: [setting("six", 6), setting("twelve", 12), setting("one", 1)],
      entry_logs: [
        log("six-old", "six", "2026-06-29"),
        log("six-recent", "six", "2026-08-01"),
        log("twelve-kept", "twelve", "2026-02-01"),
        log("one-old", "one", "2026-11-15"),
        log("never-chose", "nobody", "2020-01-01"),
      ],
    };

    const result = await cleanUpExpiredHistory(createFakeSupabase(tables), now);

    expect(result.deleted).toBe(2);
    expect(tables.entry_logs.map((row) => row.id)).toEqual(["six-recent", "twelve-kept", "never-chose"]);
  });

  it("keeps protected logs and logs whose entry cannot be read, across capped pages", async () => {
    const protectedLogs = [1, 2, 3].map((n) =>
      log(`forever-${n}`, "six", "2026-01-01", { metadata: { keep_history_forever: true } })
    );
    const tables = {
      settings: [setting("six", 6)],
      entry_logs: [
        ...protectedLogs,
        log("unreadable", "six", "2026-01-01", null),
        ...[1, 2, 3].map((n) => log(`old-${n}`, "six", "2026-01-01")),
      ],
    };

    const result = await cleanUpExpiredHistory(createFakeSupabase(tables), now);

    expect(result.deleted).toBe(3);
    expect(tables.entry_logs.map((row) => row.id)).toEqual(["forever-1", "forever-2", "forever-3", "unreadable"]);
  });

  it("warns from three days before through the deletion date without deleting", async () => {
    const tables = {
      settings: [setting("twelve", 12)],
      entry_logs: [
        log("today", "twelve", "2025-12-31"),
        log("in-three", "twelve", "2026-01-03"),
        log("in-four", "twelve", "2026-01-04"),
      ],
    };

    const result = await cleanUpExpiredHistory(createFakeSupabase(tables), now);

    expect(result.deleted).toBe(0);
    expect(tables.entry_logs).toHaveLength(3);
    expect(result.warningsByUser.get("twelve")).toEqual([
      { entryId: "entry-today", deletionDate: "2026-12-31", days: 0 },
      { entryId: "entry-in-three", deletionDate: "2027-01-03", days: 3 },
    ]);
  });

  it("finds logs whose date is clamped at the end of a short month", async () => {
    const tables = { settings: [setting("six", 6)], entry_logs: [log("clamped", "six", "2026-02-28")] };

    const result = await cleanUpExpiredHistory(createFakeSupabase(tables), new Date("2026-08-31T23:30:00.000Z"));

    expect(result.deleted).toBe(1);
  });

  it("ignores invalid periods", async () => {
    const tables = {
      settings: [setting("zero", 0), setting("negative", -3)],
      entry_logs: [log("a", "zero", "2020-01-01"), log("b", "negative", "2020-01-01")],
    };

    expect((await cleanUpExpiredHistory(createFakeSupabase(tables), now)).deleted).toBe(0);
    expect(tables.entry_logs).toHaveLength(2);
  });
});
