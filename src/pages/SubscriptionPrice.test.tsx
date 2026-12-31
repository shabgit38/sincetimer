// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import Dashboard from "./Dashboard";
import EntryDetail from "./EntryDetail";
import type { Entry, HistoryItem } from "@/types/entry";

type Row = Record<string, unknown>;

const store = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  updates: [] as Array<{ table: string; values: Row }>,
}));

// A tiny in-memory Supabase so the real db.ts logging code runs.
vi.mock("@/lib/supabase", () => {
  const from = (table: string) => {
    const filters: Array<(row: Row) => boolean> = [];
    let write: (() => void) | null = null;
    const rows = () => (store.tables[table] ?? []).filter((row) => filters.every((filter) => filter(row)));
    const run = () => {
      write?.();
      write = null;
      return rows();
    };
    const query = {
      select: () => query,
      order: () => query,
      eq: (key: string, value: unknown) => {
        filters.push((row) => row[key] === value);
        return query;
      },
      in: (key: string, values: unknown[]) => {
        filters.push((row) => values.includes(row[key]));
        return query;
      },
      insert: (values: Row | Row[]) => {
        const added = [values].flat().map((row, index) => ({ id: `${table}-new-${index}`, ...row }));
        store.tables[table] = [...(store.tables[table] ?? []), ...added];
        filters.push((row) => added.some((item) => item.id === row.id));
        return query;
      },
      upsert: () => query,
      update: (values: Row) => {
        write = () => {
          store.updates.push({ table, values });
          rows().forEach((row) => Object.assign(row, values));
        };
        return query;
      },
      single: async () => ({ data: run()[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (resolve: (result: { data: Row[]; error: null }) => unknown) =>
        Promise.resolve({ data: run().map((row) => ({ ...row })), error: null }).then(resolve),
    };
    return query;
  };
  return { supabase: { auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) }, from } };
});

vi.mock("@/lib/plans", () => ({
  getAllPlanSessions: vi.fn().mockResolvedValue([]),
  getPlanMetrics: vi.fn(),
  updatePlanSessionStatus: vi.fn(),
}));

const entry: Entry = {
  id: "gas",
  user_id: "user-1",
  title: "gas received",
  area: "home",
  category: "subscription",
  entry_date: "2025-10-18T00:00:00.000Z",
  next_due_date: "2026-12-31T00:00:00.000Z",
  repeat_interval_days: null,
  metadata: { currency: "INR", billing_cycle: "quarterly", subscription_type: "refill" },
  price: null,
  notes: null,
  reminder_enabled: false,
  reminder_time: null,
  created_at: "2025-10-18T00:00:00.000Z",
  updated_at: "2025-10-18T00:00:00.000Z",
};

const log: HistoryItem = {
  id: "log-1",
  entry_id: "gas",
  user_id: "user-1",
  logged_date: "2026-10-03T00:00:00.000Z",
  notes: "",
  price: 994,
  currency: "INR",
  created_at: "2026-10-03T00:00:00.000Z",
};

const renderEntry = () =>
  render(
    <MemoryRouter initialEntries={["/entry/gas"]}>
      <Routes>
        <Route path="/entry/:id" element={<EntryDetail />} />
      </Routes>
    </MemoryRouter>
  );

const expectEntryPriceUntouched = () => {
  const entryUpdates = store.updates.filter((update) => update.table === "entries");
  expect(entryUpdates.length).toBeGreaterThan(0);
  entryUpdates.forEach((update) => expect(update.values).not.toHaveProperty("price"));
  expect(store.tables.entries[0].price).toBeNull();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T12:00:00.000Z") });
  store.updates = [];
  store.tables = { entries: [{ ...entry }], entry_logs: [{ ...log }], settings: [{ user_id: "user-1", key: "history_months", value: 6 }], plan_sessions: [], areas: [], categories: [] };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("subscription entry price", () => {
  it("labels the start date and leaves it out of the log count", async () => {
    renderEntry();

    const label = await screen.findByText("Start date · always kept");
    expect(label.parentElement).toHaveTextContent("Entry price: Not recorded");
    expect(screen.getByText("1 log kept for 6 months.")).toBeInTheDocument();
  });

  it("stays empty when a payment is logged from the entry page", async () => {
    renderEntry();
    const priceInput = await screen.findByLabelText("Subscription price");
    await waitFor(() => expect(priceInput).toHaveValue(994));

    await userEvent.type(priceInput, "1050", { initialSelectionStart: 0, initialSelectionEnd: 3 });
    expect(priceInput).toHaveValue(1050);
    await userEvent.type(screen.getByLabelText("Log date"), "2026-12-30");
    await userEvent.click(screen.getByRole("button", { name: "Log Again" }));

    expect(await screen.findByText("2 logs kept for 6 months.")).toBeInTheDocument();
    expect(store.tables.entry_logs[1].price).toBe(1050);
    expect(priceInput).toHaveValue(1050);
    expectEntryPriceUntouched();
  });

  it("stays empty when a log is edited", async () => {
    renderEntry();
    await userEvent.click(await screen.findByRole("button", { name: "Edit history for gas received" }));
    const priceInput = screen.getByLabelText("Log price");
    await userEvent.clear(priceInput);
    await userEvent.type(priceInput, "900");
    await userEvent.click(screen.getByRole("button", { name: "Save history changes" }));

    await waitFor(() => expect(store.tables.entry_logs[0].price).toBe(900));
    await waitFor(expectEntryPriceUntouched);
  });

  it("stays empty when marked done on the dashboard, which pre-fills the last payment", async () => {
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );
    await userEvent.click(await screen.findByRole("button", { name: "Done" }));
    expect(screen.getByLabelText("Price for gas received")).toHaveValue(994);
    await userEvent.click(screen.getByRole("button", { name: "Save completed entry" }));

    await waitFor(() => expect(store.tables.entry_logs).toHaveLength(2));
    expect(store.tables.entry_logs[1].price).toBe(994);
    await waitFor(expectEntryPriceUntouched);
  });
});
