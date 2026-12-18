import { differenceInCalendarDays, isValid, parseISO } from "date-fns";

import type { PlanStatus } from "@/types/plan";

export function getPlanStatus(metadata: Record<string, unknown>): PlanStatus {
  if (metadata.plan_status === "paused" || metadata.plan_status === "completed") {
    return metadata.plan_status;
  }
  return "active";
}

export function getPlanPauseShiftDays(pausedAt: unknown, resumedAt = new Date()): number {
  if (pausedAt === null || pausedAt === undefined) return 0;
  if (typeof pausedAt !== "string") throw new Error("The plan pause date is invalid.");

  const parsedPausedAt = parseISO(pausedAt);
  if (!isValid(parsedPausedAt) || !isValid(resumedAt)) {
    throw new Error("The plan pause date is invalid.");
  }

  const shiftDays = differenceInCalendarDays(resumedAt, parsedPausedAt);
  if (shiftDays < 0) throw new Error("The resume date cannot be before the pause date.");
  return shiftDays;
}

export function isPlanStatusReadOnly(status: PlanStatus): boolean {
  return status !== "active";
}
