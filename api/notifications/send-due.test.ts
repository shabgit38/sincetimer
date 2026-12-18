import { describe, expect, it } from "vitest";

import { shouldSendReminder } from "./send-due";

describe("shouldSendReminder", () => {
  it("uses the entry timezone and reminder-before-days setting", () => {
    const entry = {
      id: "entry-1",
      user_id: "user-1",
      title: "Review notes",
      category: "Learning",
      next_due_date: "2026-01-03T00:00:00.000Z",
      reminder_time: "09:00",
      metadata: { reminder_before_days: 1 },
    };

    expect(
      shouldSendReminder(entry, "America/Los_Angeles", new Date("2026-01-02T16:59:00.000Z")).due
    ).toBe(false);
    expect(
      shouldSendReminder(entry, "America/Los_Angeles", new Date("2026-01-02T17:00:00.000Z")).due
    ).toBe(true);
  });

  it("does not send reminders for archived reading groups", () => {
    const entry = {
      id: "entry-1",
      user_id: "user-1",
      title: "Archived list",
      category: "Reading",
      next_due_date: "2026-01-02T00:00:00.000Z",
      reminder_time: "09:00",
      metadata: { reading_archived: true },
    };

    expect(
      shouldSendReminder(entry, "America/Los_Angeles", new Date("2026-01-02T17:00:00.000Z")).due
    ).toBe(false);
  });
});
