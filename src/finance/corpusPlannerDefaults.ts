export interface CorpusPlannerInputs {
  startYear: number;
  currentAge: number;
  retirementAge: number;
  monthlySip: number;
  sipStepUpPercent: number;
  existingCorpus: number;
  expectedReturnPercent: number;
  annualLumpsum: number;
  currentMonthlyExpense: number;
  inflationPercent: number;
  withdrawalRatePercent: number;
}

export interface CorpusPlannerDefaults {
  inputs: CorpusPlannerInputs;
  lumpsumOverrides: Record<number, number>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readFiniteNumber(record: Record<string, unknown>, key: keyof CorpusPlannerInputs): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Saved Corpus Planner value "${key}" is invalid.`);
  }
  return value;
}

export function parseCorpusPlannerDefaults(value: unknown): CorpusPlannerDefaults {
  if (!isRecord(value) || !isRecord(value.inputs) || !isRecord(value.lumpsumOverrides)) {
    throw new Error("Saved Corpus Planner defaults are invalid.");
  }

  const inputs: CorpusPlannerInputs = {
    startYear: readFiniteNumber(value.inputs, "startYear"),
    currentAge: readFiniteNumber(value.inputs, "currentAge"),
    retirementAge: readFiniteNumber(value.inputs, "retirementAge"),
    monthlySip: readFiniteNumber(value.inputs, "monthlySip"),
    sipStepUpPercent: readFiniteNumber(value.inputs, "sipStepUpPercent"),
    existingCorpus: readFiniteNumber(value.inputs, "existingCorpus"),
    expectedReturnPercent: readFiniteNumber(value.inputs, "expectedReturnPercent"),
    annualLumpsum: readFiniteNumber(value.inputs, "annualLumpsum"),
    currentMonthlyExpense: readFiniteNumber(value.inputs, "currentMonthlyExpense"),
    inflationPercent: readFiniteNumber(value.inputs, "inflationPercent"),
    withdrawalRatePercent: readFiniteNumber(value.inputs, "withdrawalRatePercent"),
  };
  const lumpsumOverrides: Record<number, number> = {};

  for (const [yearKey, amount] of Object.entries(value.lumpsumOverrides)) {
    const year = Number(yearKey);
    if (
      !Number.isInteger(year) ||
      String(year) !== yearKey ||
      typeof amount !== "number" ||
      !Number.isFinite(amount) ||
      amount < 0
    ) {
      throw new Error(`Saved Corpus Planner lumpsum for "${yearKey}" is invalid.`);
    }
    lumpsumOverrides[year] = amount;
  }

  return { inputs, lumpsumOverrides };
}
