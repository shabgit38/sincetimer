// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import App from "./App";
// Loaded up front so the lazy route does not outlast the default wait on a busy machine.
import "./pages/Dashboard";
import type { Entry } from "@/types/entry";

const signOut = vi.hoisted(() => vi.fn());

vi.mock("./lib/supabase", () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "user-1" } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
      signOut,
    },
  },
}));
vi.mock("./pages/Reading", () => ({ default: () => <p>Reading page</p> }));
vi.mock("@/lib/plans", () => ({
  getAllPlanSessions: vi.fn().mockResolvedValue([]),
  getPlanMetrics: vi.fn(),
  updatePlanSessionStatus: vi.fn(),
}));
vi.mock("@/lib/db", () => {
  const option = (name: string) => ({ id: name, user_id: "user-1", name, created_at: "", updated_at: "" });
  const entry = (title: string, area: string): Entry => ({
    id: title,
    user_id: "user-1",
    title,
    area,
    category: "routine",
    entry_date: "2026-01-01T00:00:00.000Z",
    next_due_date: "2026-01-02T00:00:00.000Z",
    repeat_interval_days: null,
    metadata: {},
    price: null,
    notes: null,
    reminder_enabled: false,
    reminder_time: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  });
  return {
    getAllEntries: vi.fn().mockResolvedValue([entry("Checkup", "health"), entry("Curtains", "home")]),
    getAreas: vi.fn().mockResolvedValue([option("health"), option("home")]),
    getCategories: vi.fn().mockResolvedValue([option("routine")]),
    getHistoryForEntries: vi.fn().mockResolvedValue([]),
    getHistoryMonths: vi.fn().mockResolvedValue(null),
    insertArea: vi.fn(),
    insertCategory: vi.fn(),
    logEntryAgain: vi.fn(),
    renameArea: vi.fn(),
    renameCategory: vi.fn(),
    updateEntry: vi.fn(),
    updateTaskStatus: vi.fn(),
  };
});

const renderApp = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );

beforeEach(() => signOut.mockReset());
afterEach(cleanup);

describe("app header", () => {
  it("returns to the dashboard from another screen through the logo", async () => {
    renderApp("/reading");
    expect(await screen.findByText("Reading page")).toBeInTheDocument();
    const header = screen.getByRole("banner");
    expect(within(header).getByText(/\d{4}$/)).toBeInTheDocument();
    expect(within(header).queryByRole("button", { name: "Filters and sort" })).not.toBeInTheDocument();
    expect(within(header).getByRole("link", { name: "Add entry" })).toHaveAttribute("href", "/add");

    await userEvent.click(within(header).getByRole("link", { name: "GUIDR" }));

    expect(await screen.findByText("Checkup")).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: "Filters and sort" })).toBeInTheDocument();
  });

  it("lists every screen and Sign out in the menu", async () => {
    renderApp("/reading");
    await userEvent.click(await screen.findByRole("button", { name: "Open navigation menu" }));

    for (const [name, href] of [["Dashboard", "/"], ["Goals", "/goals"], ["Reading", "/reading"], ["FinPlanner", "/finplanner"]]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    }
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("filters from the header and shows what is active", async () => {
    renderApp("/");
    expect(await screen.findByText("Curtains")).toBeInTheDocument();
    expect(screen.queryByText("Showing:")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Filters and sort" }));
    expect(screen.getByLabelText("Sort")).toHaveValue("overdue");
    await userEvent.click(screen.getByText("All areas", { selector: "summary span" }));
    await userEvent.click(screen.getByRole("button", { name: "Health" }));

    expect(screen.getByText("Checkup")).toBeInTheDocument();
    expect(screen.queryByText("Curtains")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filters and sort, 1 active" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Remove area filter: Health" }));
    expect(screen.getByText("Curtains")).toBeInTheDocument();
    expect(screen.queryByText("Showing:")).not.toBeInTheDocument();
  });

  it("closes the filter pop-up on an outside click or Escape", async () => {
    renderApp("/");
    const button = await screen.findByRole("button", { name: "Filters and sort" });

    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(document.body);
    expect(button).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button);
    await userEvent.keyboard("{Escape}");
    expect(button).toHaveAttribute("aria-expanded", "false");
  });
});
