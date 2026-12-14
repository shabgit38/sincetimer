import { describe, expect, it } from "vitest";
import { parseCorpusPlannerDefaults } from "./corpusPlannerDefaults";

const defaults = {
  inputs: {
    startYear: 2025,
    currentAge: 39,
    retirementAge: 58,
    monthlySip: 5000,
    sipStepUpPercent: 20,
    existingCorpus: 450000,
    expectedReturnPercent: 10,
    annualLumpsum: 0,
    currentMonthlyExpense: 50000,
    inflationPercent: 8,
    withdrawalRatePercent: 4,
  },
  lumpsumOverrides: { "2027": 12000 },
};

describe("Corpus Planner defaults", () => {
  it("parses inputs and annual lumpsum overrides", () => {
    expect(parseCorpusPlannerDefaults(defaults)).toEqual({
      ...defaults,
      lumpsumOverrides: { 2027: 12000 },
    });
  });

  it("rejects invalid input values and lumpsum overrides", () => {
    expect(() => parseCorpusPlannerDefaults({
      ...defaults,
      inputs: { ...defaults.inputs, monthlySip: Number.NaN },
    })).toThrow(/monthlySip/);
    expect(() => parseCorpusPlannerDefaults({
      ...defaults,
      lumpsumOverrides: { "not-a-year": 1000 },
    })).toThrow(/not-a-year/);
    expect(() => parseCorpusPlannerDefaults({
      ...defaults,
      lumpsumOverrides: { "2027": -1 },
    })).toThrow(/2027/);
  });
});
