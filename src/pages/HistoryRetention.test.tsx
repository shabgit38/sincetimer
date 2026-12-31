// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import Dashboard from "./Dashboard";
import EntryDetail from "./EntryDetail";
import {
  getAllEntries,
  getEntryById,
  getHistoryForEntries,
  getHistoryForEntry,
  getHistoryMonths,
  updateEntry,
} from "@/lib/db";
import type { Entry, HistoryItem } from "@/types/entry";

vi.mock("@/lib/db", () => ({
  deleteEntry: vi.fn(),
  deleteHistory: vi.fn(),
  getAllEntries: vi.fn(),
  getAreas: vi.fn().mockResolvedValue([]),
  getCategories: vi.fn().mockResolvedValue([]),
  getEntryById: vi.fn(),
  getHistoryForEntries: vi.fn(),
  getHistoryForEntry: vi.fn(),
  getHistoryMonths: vi.fn(),
  insertArea: vi.fn(),
  insertCategory: vi.fn(),
  logEntryAgain: vi.fn(),
  pauseEntry: vi.fn(),
  renameArea: vi.fn(),
  renameCategory: vi.fn(),
  resumeEntry: vi.fn(),
  updateEntry: vi.fn(),
  updateHistory: vi.fn(),
  updateTaskStatus: vi.fn(),
}));

vi.mock("@/lib/plans", () => ({
  getAllPlanSessions: vi.fn().mockResolvedValue([]),
  getPlanMetrics: vi.fn(),
  updatePlanSessionStatus: vi.fn(),
}));

const entry: Entry = {
  id: "yoga",
  user_id: "user-1",
  title: "Yoga",
  area: "Health",
  category: "Habit",
  entry_date: "2026-12-30T12:00:00.000Z",
  next_due_date: null,
  repeat_interval_days: null,
  metadata: {},
  price: null,
  notes: null,
  reminder_enabled: false,
  reminder_time: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const makeLog = (id: string, loggedDate: string): HistoryItem => ({
  id,
  entry_id: entry.id,
  user_id: "user-1",
  logged_date: loggedDate,
  notes: "",
  price: null,
  currency: null,
  created_at: loggedDate,
});

const history = [
  makeLog("recent", "2026-11-15T12:00:00.000Z"),
  makeLog("expiring", "2026-07-02T12:00:00.000Z"),
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T12:00:00.000Z") });
  vi.mocked(getAllEntries).mockResolvedValue([entry]);
  vi.mocked(getEntryById).mockResolvedValue(entry);
  vi.mocked(getHistoryForEntries).mockResolvedValue(history);
  vi.mocked(getHistoryForEntry).mockResolvedValue(history);
  vi.mocked(getHistoryMonths).mockResolvedValue(6);
  vi.mocked(updateEntry).mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("expiring history", () => {
  it("names the affected entry in the dashboard banner and can keep it forever", async () => {
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(await screen.findByRole("link", { name: "Yoga" })).toHaveAttribute("href", "/entry/yoga");
    expect(screen.getByText(/Deletes in 2 days/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Keep history forever for Yoga" }));

    expect(updateEntry).toHaveBeenCalledWith("yoga", {
      metadata: { history_retention_choice: "forever", keep_history_forever: true },
    });
    await waitFor(() => expect(screen.queryByText("History deletion approaching")).not.toBeInTheDocument());
  });

  it("shows records past retention that cleanup has not removed", async () => {
    const overdue = [
      makeLog("old-1", "2026-05-01T12:00:00.000Z"),
      makeLog("old-2", "2026-05-02T12:00:00.000Z"),
    ];
    vi.mocked(getHistoryForEntries).mockResolvedValue(overdue);
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(await screen.findByText("2 records · Past retention, will be deleted at next cleanup")).toBeInTheDocument();
    expect(screen.getByText(/^2 logged history records are past retention/)).toBeInTheDocument();
    expect(screen.queryByText(/within the next 3 days/)).not.toBeInTheDocument();
  });

  it("does not warn until a retention period is chosen", async () => {
    vi.mocked(getHistoryMonths).mockResolvedValue(null);
    render(
      <MemoryRouter initialEntries={["/entry/yoga"]}>
        <Dashboard />
        <Routes>
          <Route path="/entry/:id" element={<EntryDetail />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("3 events kept until you choose a retention period in Settings.")).toBeInTheDocument();
    expect(await screen.findByText("Unscheduled")).toBeInTheDocument();
    expect(screen.queryByText("History deletion approaching")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Deletes /)).not.toBeInTheDocument();
  });

  it("marks only the expiring record on the entry page", async () => {
    render(
      <MemoryRouter initialEntries={["/entry/yoga"]}>
        <Routes>
          <Route path="/entry/:id" element={<EntryDetail />} />
        </Routes>
      </MemoryRouter>
    );

    const label = await screen.findByText("Deletes in 2 days");
    expect(label.parentElement).toHaveTextContent("July 2nd, 2026");
    expect(screen.getAllByText(/^Deletes /)).toHaveLength(1);
    expect(screen.getByText("3 events kept for 6 months.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Keep forever" }));
    await waitFor(() => expect(screen.queryByText(/^Deletes /)).not.toBeInTheDocument());
    expect(screen.getByText("3 events kept forever.")).toBeInTheDocument();
  });
});
