import { describe, expect, it } from "vitest";
import { calculateRequiredSipEstimate } from "./retirementContributions";

describe("required SIP estimates", () => {
  it("recalculates the required contribution from the current-year corpus and scheduled SIP", () => {
    const estimate = calculateRequiredSipEstimate({
      projectionRows: [{ year: 2025, projectedCorpus: 1_000_000 }],
      startYear: 2025,
      currentYear: 2026,
      retirementYear: 2029,
      monthlySip: 5000,
      sipStepUpPercent: 20,
      existingCorpus: 450_000,
      targetCorpus: 1_262_080,
      expectedReturnPercent: 0,
    });

    expect(estimate).toMatchObject({
      contributionYear: 2026,
      openingCorpus: 1_000_000,
      scheduledMonthlySip: 6000,
      yearsRemaining: 3,
      requiredStepUpSip: 6000,
      requiredFixedSip: 7280,
      gap: 0,
    });
  });

  it("uses the projection start year and existing corpus when the start year is in the future", () => {
    const estimate = calculateRequiredSipEstimate({
      projectionRows: [],
      startYear: 2028,
      currentYear: 2026,
      retirementYear: 2030,
      monthlySip: 5000,
      sipStepUpPercent: 10,
      existingCorpus: 250_000,
      targetCorpus: 300_000,
      expectedReturnPercent: 0,
    });

    expect(estimate.contributionYear).toBe(2028);
    expect(estimate.openingCorpus).toBe(250_000);
    expect(estimate.scheduledMonthlySip).toBe(5000);
    expect(estimate.yearsRemaining).toBe(2);
  });
});
