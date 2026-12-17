import { describe, expect, it } from "vitest";

import { generatePlanSessions, getScheduledWeekdayLabels } from "@/lib/planScheduler";

describe("getScheduledWeekdayLabels", () => {
  it("returns selected weekdays in calendar order", () => {
    const weekdayName = (day: number) =>
      new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(new Date(2023, 0, day + 1));

    expect(getScheduledWeekdayLabels({
      mode: "weekdays",
      interval: 1,
      weekdays: [6, 2, 6, 1],
    })).toEqual([weekdayName(1), weekdayName(2), weekdayName(6)]);
  });

  it("returns no labels for schedules without selected weekdays", () => {
    expect(getScheduledWeekdayLabels({ mode: "days", interval: 2, weekdays: [] })).toEqual([]);
    expect(getScheduledWeekdayLabels(null)).toEqual([]);
  });
});

describe("generatePlanSessions", () => {
  it("generates scheduled sessions without assigning backlog topics", () => {
    const sessions = generatePlanSessions({
      entryId: "plan-1",
      title: "Economics",
      planType: "learning",
      startDate: "2026-01-01",
      endDate: "2026-01-05",
      schedule: { mode: "days", interval: 2, weekdays: [] },
    });

    expect(sessions).toHaveLength(3);
    expect(sessions.every((session) => session.title === "Economics")).toBe(true);
    expect(sessions.every((session) => Object.keys(session.metadata).length === 0)).toBe(true);
  });
});
