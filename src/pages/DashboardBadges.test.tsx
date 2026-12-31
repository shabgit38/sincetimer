// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import Dashboard from "./Dashboard";
import { getAllEntries, updateEntry } from "@/lib/db";
import { getAllPlanSessions } from "@/lib/plans";
import type { Entry } from "@/types/entry";
import type { PlanSession } from "@/types/plan";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/db", () => ({
  getAllEntries: vi.fn(),
  getAreas: vi.fn().mockResolvedValue([]),
  getCategories: vi.fn().mockResolvedValue([]),
  getHistoryForEntries: vi.fn().mockResolvedValue([]),
  getHistoryMonths: vi.fn().mockResolvedValue(null),
  insertArea: vi.fn(),
  insertCategory: vi.fn(),
  logEntryAgain: vi.fn(),
  renameArea: vi.fn(),
  renameCategory: vi.fn(),
  updateEntry: vi.fn(),
  updateTaskStatus: vi.fn(),
}));
vi.mock("@/lib/plans", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/plans")>()),
  getAllPlanSessions: vi.fn(),
}));

const makeEntry = (id: string, overrides: Partial<Entry> = {}): Entry => ({
  id,
  user_id: "user-1",
  title: id,
  area: "Personal",
  category: "Routine",
  entry_date: "2026-12-01T12:00:00.000Z",
  next_due_date: null,
  repeat_interval_days: null,
  metadata: {},
  price: null,
  notes: null,
  reminder_enabled: false,
  reminder_time: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

const makeSession = (entryId: string, date: string, status: PlanSession["status"]): PlanSession => ({
  id: `${entryId}-${date}`,
  entry_id: entryId,
  user_id: "user-1",
  session_date: `${date}T12:00:00.000Z`,
  session_type: "learn",
  title: entryId,
  status,
  completed_at: status === "completed" ? `${date}T12:00:00.000Z` : null,
  score: null,
  notes: null,
  metadata: {},
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
});

const renderDashboard = (entries: Entry[], sessions: PlanSession[] = []) => {
  vi.mocked(getAllEntries).mockResolvedValue(entries);
  vi.mocked(getAllPlanSessions).mockResolvedValue(sessions);
  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  );
};

// Thursday; the week runs from Monday Dec 28.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T12:00:00.000Z") });
  vi.mocked(updateEntry).mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("dashboard badges", () => {
  it("shows progress against sessions due so far and the week only when something was missed", async () => {
    renderDashboard(
      [makeEntry("Behind", { category: "Learning" }), makeEntry("Steady", { category: "Learning" })],
      [
        makeSession("Behind", "2026-12-20", "completed"),
        makeSession("Behind", "2026-12-29", "missed"),
        makeSession("Behind", "2026-12-31", "scheduled"),
        makeSession("Behind", "2027-03-01", "scheduled"),
        makeSession("Steady", "2026-12-29", "completed"),
        makeSession("Steady", "2026-12-31", "scheduled"),
      ]
    );

    expect(await screen.findByText("50% on track")).toHaveAttribute(
      "title",
      "1 of 2 sessions due so far done · 1/4 of the whole plan"
    );
    expect(screen.getByText("100% on track")).toBeInTheDocument();
    expect(screen.getAllByText(/this week$/).map((badge) => badge.textContent)).toEqual(["0/2 this week"]);
    expect(screen.getAllByRole("option", { name: "MVP: 20 min" })).toHaveLength(2);
  });

  it("hides progress before any session was due", async () => {
    renderDashboard([makeEntry("New", { category: "Learning" })], [makeSession("New", "2026-12-31", "scheduled")]);

    expect(await screen.findByText("Due today")).toBeInTheDocument();
    expect(screen.queryByText(/on track/)).not.toBeInTheDocument();
  });

  it("uses singular grammar, and drops the paused badge and retention menu", async () => {
    renderDashboard([
      makeEntry("Late", { next_due_date: "2026-12-30T12:00:00.000Z" }),
      makeEntry("Resting", { metadata: { paused_at: "2026-12-01T00:00:00.000Z" } }),
    ]);

    expect(await screen.findByText("1 day overdue")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Resting" })).toBeInTheDocument();
    expect(screen.getAllByText("Paused")).toHaveLength(1);
    expect(screen.queryByLabelText(/Set history retention/)).not.toBeInTheDocument();
  });

  it("shows the reading status in its menu", async () => {
    renderDashboard([
      makeEntry("Book", {
        category: "Reading",
        metadata: { reading_status: "reading", reading_started_date: "2026-12-21" },
      }),
    ]);

    expect(await screen.findByText("Reading for 10 days")).toBeInTheDocument();
    const status = screen.getByLabelText("Reading status for Book");
    expect(status).toHaveValue("reading");

    await userEvent.selectOptions(status, "done");
    expect(updateEntry).toHaveBeenCalledWith(
      "Book",
      expect.objectContaining({ metadata: expect.objectContaining({ reading_status: "done" }) })
    );
  });
});
