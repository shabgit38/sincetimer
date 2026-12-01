import { describe, expect, it } from "vitest";

import { createFreshListItems, formatListCycleNotes, sortListItems, type ListItem } from "@/lib/listItems";

describe("sortListItems", () => {
  it("keeps unchecked items first and checked items last while preserving their order", () => {
    const items: ListItem[] = [
      { id: "checked-first", text: "Done first", completed: true },
      { id: "open-first", text: "Open first", completed: false },
      { id: "checked-second", text: "Done second", completed: true },
      { id: "open-second", text: "Open second", completed: false },
    ];

    expect(sortListItems(items).map((item) => item.id)).toEqual([
      "open-first",
      "open-second",
      "checked-first",
      "checked-second",
    ]);
  });
});

describe("recurring list cycles", () => {
  it("creates a fresh unchecked copy with a new item id", () => {
    const items: ListItem[] = [
      { id: "original-1", text: "Groceries", completed: true },
      { id: "original-2", text: "Laundry", completed: false },
    ];

    const freshItems = createFreshListItems(items);

    expect(freshItems).toHaveLength(2);
    expect(freshItems.map((item) => item.text)).toEqual(["Groceries", "Laundry"]);
    expect(freshItems.every((item) => !item.completed)).toBe(true);
    expect(freshItems.every((item, index) => item.id !== items[index].id)).toBe(true);
  });

  it("formats the previous cycle completion state for history", () => {
    const items: ListItem[] = [
      { id: "1", text: "Groceries", completed: true },
      { id: "2", text: "Laundry", completed: false },
    ];

    expect(formatListCycleNotes(items)).toBe(
      "List cycle: 1 of 2 completed. Completed: Groceries. Remaining: Laundry"
    );
  });
});
