import { addMonths, addWeeks, addYears, isBefore, isValid, parseISO, startOfDay } from "date-fns";

export type SubscriptionBillingCycle = "weekly" | "monthly" | "quarterly" | "yearly" | "custom";
export type SubscriptionRenewalType = "fixed" | "refill";

export function getLatestLoggedPrice(history: Array<{ logged_date: string; price: number | null }>): number | null {
  let latest: { time: number; price: number } | null = null;
  for (const record of history) {
    const time = new Date(record.logged_date).getTime();
    if (typeof record.price === "number" && (!latest || time > latest.time)) latest = { time, price: record.price };
  }
  return latest?.price ?? null;
}

export function getBillingCycle(value: unknown): SubscriptionBillingCycle {
  if (value === "weekly" || value === "quarterly" || value === "yearly" || value === "custom") return value;
  return "monthly";
}

export function getSubscriptionRenewalType(value: unknown): SubscriptionRenewalType {
  return value === "refill" ? "refill" : "fixed";
}

function addBillingCycle(date: Date, cycle: SubscriptionBillingCycle) {
  if (cycle === "weekly") return addWeeks(date, 1);
  if (cycle === "quarterly") return addMonths(date, 3);
  if (cycle === "yearly") return addYears(date, 1);
  return addMonths(date, 1);
}

export function getNextSubscriptionDueDate(
  startDate: string,
  cycle: SubscriptionBillingCycle,
  renewalType: SubscriptionRenewalType,
  fromDate: Date = new Date(),
  options: { afterFromDate?: boolean } = {}
) {
  if (cycle === "custom") return null;

  if (renewalType === "refill") {
    return addBillingCycle(fromDate, cycle);
  }

  return getNextSubscriptionRenewalDate(startDate, cycle, fromDate, options);
}

export function getNextSubscriptionRenewalDate(
  startDate: string,
  cycle: SubscriptionBillingCycle,
  fromDate: Date = new Date(),
  options: { afterFromDate?: boolean } = {}
) {
  if (cycle === "custom") return null;

  const parsedStart = parseISO(startDate);
  if (!isValid(parsedStart)) return null;

  let renewalDate = addBillingCycle(parsedStart, cycle);
  const today = startOfDay(fromDate);
  while (
    isBefore(startOfDay(renewalDate), today) ||
    (options.afterFromDate && startOfDay(renewalDate).getTime() === today.getTime())
  ) {
    renewalDate = addBillingCycle(renewalDate, cycle);
  }
  return renewalDate;
}

export function getNextSubscriptionRenewalIso(
  startDate: string,
  cycle: SubscriptionBillingCycle,
  fromDate: Date = new Date(),
  options: { afterFromDate?: boolean } = {}
) {
  return getNextSubscriptionRenewalDate(startDate, cycle, fromDate, options)?.toISOString() ?? null;
}
