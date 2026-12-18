// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

import Reading from "./Reading";
import { deleteEntries, deleteEntry, getAllEntries, insertEntries, insertEntry, updateEntry } from "@/lib/db";
import type { Entry } from "@/types/entry";

vi.mock("@/lib/db", () => ({
  deleteEntries: vi.fn(),
  deleteEntry: vi.fn(),
  getAllEntries: vi.fn(),
  insertEntries: vi.fn(),
  insertEntry: vi.fn(),
  updateEntry: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(deleteEntries).mockResolvedValue(undefined);
  vi.mocked(deleteEntry).mockResolvedValue(undefined);
  vi.mocked(getAllEntries).mockResolvedValue([]);
  vi.mocked(insertEntry).mockResolvedValue("new-reading-entry");
  vi.mocked(insertEntries).mockResolvedValue(undefined);
  vi.mocked(updateEntry).mockResolvedValue(undefined);
});

describe("Reading entry form", () => {
  it("groups active and completed reading items by type", async () => {
    const makeEntry = (id: string, type: string, status: string): Entry => ({
      id,
      user_id: "user-1",
      title: id,
      area: "Personal",
      category: "Reading",
      entry_date: "2026-01-01T00:00:00.000Z",
      next_due_date: null,
      repeat_interval_days: null,
      metadata: { reading_type: type, reading_status: status, reading_topic: `Topic ${id}` },
      price: null,
      notes: null,
      reminder_enabled: false,
      reminder_time: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    });
    vi.mocked(getAllEntries).mockResolvedValue([
      makeEntry("article-in-progress", "article", "reading"),
      makeEntry("book-to-read", "book", "to_read"),
      makeEntry("article-completed", "article", "done"),
    ]);

    render(
      <MemoryRouter>
        <Reading />
      </MemoryRouter>
    );

    expect(await screen.findAllByRole("heading", { name: /^Article/ })).toHaveLength(2);
    expect(screen.getByRole("heading", { name: /^Book/ })).toBeInTheDocument();
    const articleTitle = screen.getByRole("heading", { name: "article-in-progress" });
    const articleRow = articleTitle.parentElement?.parentElement;
    if (!articleRow) throw new Error("Expected the article title to be inside its entry row");
    expect(within(articleRow).queryByText("Article", { exact: true })).not.toBeInTheDocument();
    expect(screen.getByText("Topic article-in-progress").previousElementSibling).toBe(articleTitle);
  });

  it("creates an individual item with a custom type, optional link, and topic", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Reading />
      </MemoryRouter>
    );

    const typeInput = await screen.findByLabelText("Type *");
    await user.clear(typeInput);
    await user.type(typeInput, "Podcast");
    await user.type(screen.getByLabelText("Title *"), "A useful article");
    await user.type(screen.getByLabelText("Link (optional)"), "https://example.com/article");
    await user.type(screen.getByLabelText("Topic"), "Finance");
    await user.click(screen.getByRole("button", { name: "Save new reading entry" }));

    expect(insertEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "A useful article",
        metadata: expect.objectContaining({
          reading_type: "Podcast",
          reading_url: "https://example.com/article",
          reading_topic: "Finance",
          reading_status: "to_read",
        }),
      })
    );
  });

  it("splits a grouped book list and deletes the original after saving the items", async () => {
    const user = userEvent.setup();
    const group: Entry = {
      id: "group-1",
      user_id: "user-1",
      title: "Finance books",
      area: "Personal",
      category: "Reading",
      entry_date: "2026-01-01T00:00:00.000Z",
      next_due_date: null,
      repeat_interval_days: null,
      metadata: {
        reading_topic: "Finance",
        reading_status: "reading",
        reading_started_date: "2026-01-02T00:00:00.000Z",
        reading_selected_book_id: "book-1",
        reading_books: [
          { id: "book-1", title: "Book One", status: "reading" },
          { id: "book-2", title: "Book Two", status: "to_read" },
        ],
      },
      price: null,
      notes: "Keep these notes",
      reminder_enabled: false,
      reminder_time: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getAllEntries)
      .mockResolvedValueOnce([group])
      .mockResolvedValueOnce([group])
      .mockResolvedValueOnce([]);
    vi.spyOn(window, "confirm").mockReturnValue(true);

    render(
      <MemoryRouter>
        <Reading />
      </MemoryRouter>
    );

    await user.click(await screen.findByRole("button", { name: "Split into individual entries" }));

    expect(insertEntries).toHaveBeenCalledWith([
      expect.objectContaining({
        title: "Book One",
        notes: "Keep these notes",
        metadata: expect.objectContaining({
          reading_type: "book",
          reading_topic: "Finance",
          reading_status: "reading",
          reading_migration_source_group_id: group.id,
        }),
      }),
      expect.objectContaining({
        title: "Book Two",
        metadata: expect.objectContaining({
          reading_type: "book",
          reading_status: "to_read",
          reading_migration_source_book_index: 1,
        }),
      }),
    ]);
    expect(updateEntry).not.toHaveBeenCalled();
    expect(deleteEntry).toHaveBeenCalledWith(group.id);
    expect(vi.mocked(insertEntries).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(deleteEntry).mock.invocationCallOrder[0]
    );
    expect(group.metadata.reading_books).toHaveLength(2);
  });

  it("deletes existing archived originals while preserving the split reading items", async () => {
    const user = userEvent.setup();
    const archivedGroup: Entry = {
      id: "archived-group",
      user_id: "user-1",
      title: "Old book list",
      area: "Personal",
      category: "Reading",
      entry_date: "2026-01-01T00:00:00.000Z",
      next_due_date: null,
      repeat_interval_days: null,
      metadata: {
        reading_archived: true,
        reading_books: [{ id: "book-1", title: "Book One", status: "reading" }],
      },
      price: null,
      notes: "Original list notes",
      reminder_enabled: false,
      reminder_time: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };
    vi.mocked(getAllEntries)
      .mockResolvedValueOnce([archivedGroup])
      .mockResolvedValueOnce([archivedGroup])
      .mockResolvedValueOnce([]);
    vi.spyOn(window, "confirm").mockReturnValue(true);

    render(
      <MemoryRouter>
        <Reading />
      </MemoryRouter>
    );

    await user.click(await screen.findByRole("button", { name: "Delete archived originals" }));

    expect(deleteEntries).toHaveBeenCalledWith([archivedGroup.id]);
  });
});
