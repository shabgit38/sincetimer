import { generateRecurrenceDates } from "@/lib/recurrence";
import type { NewPlanSession, PlanScheduleConfig, PlanSessionType, PlanType } from "@/types/plan";

type GeneratePlanSessionsInput = {
  entryId: string;
  title: string;
  planType: PlanType;
  startDate: string;
  endDate: string;
  schedule: PlanScheduleConfig;
};

export function getScheduledWeekdayLabels(scheduleConfig: unknown): string[] {
  if (
    typeof scheduleConfig !== "object" ||
    scheduleConfig === null ||
    Array.isArray(scheduleConfig)
  ) {
    return [];
  }

  const schedule = scheduleConfig as Partial<PlanScheduleConfig>;
  if (schedule.mode !== "weekdays" || !Array.isArray(schedule.weekdays)) return [];

  const weekdays = schedule.weekdays.filter(
    (weekday): weekday is number =>
      typeof weekday === "number" && Number.isInteger(weekday) && weekday >= 0 && weekday <= 6
  );
  const formatWeekday = new Intl.DateTimeFormat(undefined, { weekday: "long" });

  return [...new Set(weekdays)]
    .sort((a, b) => a - b)
    .map((weekday) => formatWeekday.format(new Date(2023, 0, weekday + 1)));
}

function getSessionType(planType: PlanType): PlanSessionType {
  if (planType === "habit") return "habit";
  if (planType === "practice") return "practice";
  return "learn";
}

export function generatePlanSessions({
  entryId,
  title,
  planType,
  startDate,
  endDate,
  schedule,
}: GeneratePlanSessionsInput): NewPlanSession[] {
  const sessions: NewPlanSession[] = [];
  const sessionType = getSessionType(planType);
  const interval = Math.max(1, Math.floor(schedule.interval || 1));

  const addSession = (sessionDate: Date) => {
    sessions.push({
      entry_id: entryId,
      session_date: sessionDate.toISOString(),
      session_type: sessionType,
      title,
      status: "scheduled",
      score: null,
      notes: null,
      metadata: {},
    });
  };

  const dates = generateRecurrenceDates(startDate, endDate, {
    mode: schedule.mode,
    interval,
    weekdays: schedule.weekdays,
    dayOfMonth: schedule.dayOfMonth,
    date: schedule.date,
  });
  dates.forEach(addSession);

  return sessions;
}
