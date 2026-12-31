import { describe, expect, it } from "vitest";

import { getLatestLoggedPrice, getNextSubscriptionDueDate, getSubscriptionRenewalType } from "@/lib/subscriptions";

describe("getSubscriptionRenewalType", () => {
  it("defaults legacy and invalid values to fixed renewal", () => {
    expect(getSubscriptionRenewalType(undefined)).toBe("fixed");
    expect(getSubscriptionRenewalType("unknown")).toBe("fixed");
  });
});

describe("getLatestLoggedPrice", () => {
  it("uses the most recent log that has a price", () => {
    expect(
      getLatestLoggedPrice([
        { logged_date: "2026-03-20T00:00:00.000Z", price: 965 },
        { logged_date: "2026-10-03T00:00:00.000Z", price: null },
        { logged_date: "2026-07-01T00:00:00.000Z", price: 0 },
      ])
    ).toBe(0);
    expect(getLatestLoggedPrice([])).toBeNull();
  });
});

describe("getNextSubscriptionDueDate", () => {
  it("keeps fixed renewals anchored to the vendor renewal date when paid early", () => {
    const nextDue = getNextSubscriptionDueDate(
      "2026-09-18T00:00:00.000Z",
      "monthly",
      "fixed",
      new Date("2026-10-06T00:00:00.000Z"),
      { afterFromDate: true }
    );

    expect(nextDue?.toISOString()).toBe("2026-10-18T00:00:00.000Z");
  });

  it("starts a refill interval from the actual refill date", () => {
    const nextDue = getNextSubscriptionDueDate(
      "2026-09-18T00:00:00.000Z",
      "monthly",
      "refill",
      new Date("2026-10-06T00:00:00.000Z")
    );

    expect(nextDue?.toISOString()).toBe("2026-11-06T00:00:00.000Z");
  });

  it("leaves custom dates for the user to set", () => {
    expect(
      getNextSubscriptionDueDate(
        "2026-09-18T00:00:00.000Z",
        "custom",
        "refill",
        new Date("2026-10-06T00:00:00.000Z")
      )
    ).toBeNull();
  });
});
