export interface ProjectionBalance {
  year: number;
  projectedCorpus: number;
}

export interface RequiredSipEstimateInput {
  projectionRows: readonly ProjectionBalance[];
  startYear: number;
  currentYear: number;
  retirementYear: number;
  monthlySip: number;
  sipStepUpPercent: number;
  existingCorpus: number;
  targetCorpus: number;
  expectedReturnPercent: number;
}

export interface RequiredSipEstimate {
  contributionYear: number;
  openingCorpus: number;
  scheduledMonthlySip: number;
  yearsRemaining: number;
  requiredStepUpSip: number;
  requiredFixedSip: number;
  gap: number;
}

function calculateMonthlySipForTarget(
  target: number,
  existingCorpus: number,
  years: number,
  annualReturnPercent: number,
) {
  if (years <= 0) return 0;
  const months = years * 12;
  const annualReturn = annualReturnPercent / 100;
  const monthlyReturn = Math.pow(1 + annualReturn, 1 / 12) - 1;
  const futureExistingCorpus = existingCorpus * (1 + monthlyReturn) ** months;
  const gap = Math.max(0, target - futureExistingCorpus);
  if (gap === 0) return 0;
  if (monthlyReturn === 0) return gap / months;
  return (gap * monthlyReturn) / (((1 + monthlyReturn) ** months - 1) * (1 + monthlyReturn));
}

function calculateStartingSipForTarget(
  target: number,
  existingCorpus: number,
  years: number,
  annualReturnPercent: number,
  annualStepUpPercent: number,
) {
  if (years <= 0) return 0;

  const annualReturn = annualReturnPercent / 100;
  const monthlyReturn = Math.pow(1 + annualReturn, 1 / 12) - 1;
  const annualStepUp = annualStepUpPercent / 100;
  const months = years * 12;
  const corpusGrowthFactor = (1 + monthlyReturn) ** 12;
  const futureExistingCorpus = existingCorpus * (1 + monthlyReturn) ** months;
  const gap = Math.max(0, target - futureExistingCorpus);
  if (gap === 0) return 0;

  const oneYearSipFactor = monthlyReturn === 0
    ? 12
    : (((1 + monthlyReturn) ** 12 - 1) / monthlyReturn) * (1 + monthlyReturn);
  const startingSipFutureValueFactor = Array.from({ length: years }, (_, index) =>
    (1 + annualStepUp) ** index * oneYearSipFactor * corpusGrowthFactor ** (years - index - 1)
  ).reduce((total, factor) => total + factor, 0);

  return startingSipFutureValueFactor > 0 ? gap / startingSipFutureValueFactor : 0;
}

export function calculateRequiredSipEstimate(input: RequiredSipEstimateInput): RequiredSipEstimate {
  const contributionYear = Math.max(input.startYear, input.currentYear);
  const yearsRemaining = Math.max(0, input.retirementYear - contributionYear);
  const openingCorpus = input.projectionRows
    .filter((row) => row.year < contributionYear)
    .at(-1)?.projectedCorpus ?? input.existingCorpus;
  const stepUpFactor = 1 + input.sipStepUpPercent / 100;
  const scheduledMonthlySip = input.monthlySip * stepUpFactor ** Math.max(0, contributionYear - input.startYear);
  const requiredStepUpSip = calculateStartingSipForTarget(
    input.targetCorpus,
    openingCorpus,
    yearsRemaining,
    input.expectedReturnPercent,
    input.sipStepUpPercent,
  );
  const requiredFixedSip = calculateMonthlySipForTarget(
    input.targetCorpus,
    openingCorpus,
    yearsRemaining,
    input.expectedReturnPercent,
  );

  return {
    contributionYear,
    openingCorpus,
    scheduledMonthlySip,
    yearsRemaining,
    requiredStepUpSip,
    requiredFixedSip,
    gap: Math.max(0, requiredStepUpSip - scheduledMonthlySip),
  };
}
