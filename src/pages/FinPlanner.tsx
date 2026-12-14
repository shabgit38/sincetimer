import { useEffect, useMemo, useState } from "react";
import { Save as SaveIcon } from "lucide-react";
import ExpensePlanner from "@/components/finplanner/ExpensePlanner";
import type { CorpusPlannerInputs } from "@/finance/corpusPlannerDefaults";
import { calculateRequiredSipEstimate } from "@/finance/retirementContributions";
import { getSavedCorpusPlannerDefaults, saveCorpusPlannerDefaults } from "@/lib/db";

type ProjectionRow = {
  year: number;
  age: number;
  monthlySip: number;
  annualSip: number;
  sipCorpus: number;
  annualLumpsum: number;
  lumpsumCorpus: number;
  totalInvested: number;
  projectedCorpus: number;
  monthlyExpense: number;
  annualExpense: number;
};

const inputClass =
  "h-10 rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-700 focus:border-stone-500 focus:outline-none focus:ring-2 focus:ring-stone-200 dark:border-white/20 dark:bg-stone-900 dark:text-stone-100 dark:focus:border-stone-300 dark:focus:ring-white/10";

const defaultInputs: CorpusPlannerInputs = {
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
};

function formatInr(value: number) {
  return `INR ${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Math.round(value))}`;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Math.round(value));
}

function formatPercent(value: number, fractionDigits = 2) {
  return `${new Intl.NumberFormat("en-IN", { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }).format(value)}%`;
}

function clampNumber(value: number, fallback: number) {
  return Number.isFinite(value) ? value : fallback;
}

function InfoTip({ text }: { text: string }) {
  return (
    <span className="group relative inline-flex normal-case tracking-normal">
      <button
        type="button"
        className="grid h-4 w-4 place-items-center rounded-full border border-stone-300 text-[10px] font-bold text-stone-500 outline-none transition hover:border-stone-500 hover:text-stone-800 focus:border-stone-500 focus:ring-2 focus:ring-stone-300 dark:border-white/25 dark:text-stone-400 dark:hover:border-white/50 dark:hover:text-stone-100 dark:focus:ring-white/20"
        aria-label={text}
      >
        ?
      </button>
      <span role="tooltip" className="pointer-events-none absolute left-1/2 top-full z-30 mt-2 hidden w-56 -translate-x-1/2 rounded-lg border border-stone-700 bg-stone-950 px-3 py-2 text-left text-xs font-normal leading-relaxed text-white opacity-100 shadow-2xl group-hover:block group-focus-within:block dark:border-stone-300 dark:bg-stone-100 dark:text-stone-950">
        {text}
      </span>
    </span>
  );
}

function HeaderCell({ label, help, right = false, className = "" }: { label: string; help: string; right?: boolean; className?: string }) {
  return (
    <th className={`px-3 py-3 ${right ? "text-right" : "text-left"} ${className}`}>
      <span className={`inline-flex items-center gap-1.5 ${right ? "justify-end" : "justify-start"}`}>
        {label}
        <InfoTip text={help} />
      </span>
    </th>
  );
}

function calculateProjection(inputs: CorpusPlannerInputs, lumpsumOverrides: Record<number, number>): ProjectionRow[] {
  const years = Math.max(0, inputs.retirementAge - inputs.currentAge);
  const annualReturn = inputs.expectedReturnPercent / 100;
  const monthlyReturn = Math.pow(1 + annualReturn, 1 / 12) - 1;
  const inflation = inputs.inflationPercent / 100;
  const sipStepUp = inputs.sipStepUpPercent / 100;
  let sipCorpus = 0;
  let lumpsumCorpus = inputs.existingCorpus;
  let projectedCorpus = inputs.existingCorpus;

  return Array.from({ length: years }, (_, index) => {
    const year = inputs.startYear + index;
    const monthlySip = inputs.monthlySip * (1 + sipStepUp) ** index;
    const annualSip = monthlySip * 12;
    const defaultAnnualLumpsum = inputs.annualLumpsum;
    const annualLumpsum = Object.prototype.hasOwnProperty.call(lumpsumOverrides, year)
      ? lumpsumOverrides[year]
      : defaultAnnualLumpsum;
    const corpusGrowthFactor = (1 + monthlyReturn) ** 12;
    const sipFutureValue = monthlyReturn === 0
      ? annualSip
      : monthlySip * (((1 + monthlyReturn) ** 12 - 1) / monthlyReturn) * (1 + monthlyReturn);
    projectedCorpus = projectedCorpus * corpusGrowthFactor + sipFutureValue + annualLumpsum;
    sipCorpus += annualSip;
    lumpsumCorpus += annualLumpsum;
    const monthlyExpense = inputs.currentMonthlyExpense * (1 + inflation) ** index;
    const annualExpense = monthlyExpense * 12;

    return {
      year,
      age: inputs.currentAge + index,
      monthlySip,
      annualSip,
      sipCorpus,
      annualLumpsum,
      lumpsumCorpus,
      totalInvested: inputs.existingCorpus + sipCorpus + (lumpsumCorpus - inputs.existingCorpus),
      projectedCorpus,
      monthlyExpense,
      annualExpense,
    };
  });
}

function Field({
  label,
  help,
  value,
  onChange,
  suffix,
  disabled,
}: {
  label: string;
  help: string;
  value: number;
  onChange: (value: number) => void;
  suffix?: string;
  disabled?: boolean;
}) {
  return (
    <label className="grid gap-1.5">
      <span className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.16em] text-stone-500 dark:text-stone-400">{label}<InfoTip text={help} /></span>
      <div className="flex items-center gap-2">
        <input
          type="number"
          disabled={disabled}
          className={`${inputClass} w-full disabled:opacity-50`}
          value={value}
          onChange={(event) => onChange(clampNumber(event.target.valueAsNumber, 0))}
        />
        {suffix ? <span className="text-sm font-medium text-stone-500 dark:text-stone-400">{suffix}</span> : null}
      </div>
    </label>
  );
}

function SummaryCard({ label, help, value, detail, tone = "neutral" }: { label: string; help: string; value: string; detail?: string; tone?: "neutral" | "good" | "bad" }) {
  const toneClass =
    tone === "good"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200"
      : tone === "bad"
        ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200"
        : "border-stone-200 bg-white text-stone-950 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-50";

  return (
    <article className={`rounded-xl border p-4 shadow-sm ${toneClass}`}>
      <div className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.16em]">
        <span className="opacity-70">{label}</span>
        <InfoTip text={help} />
      </div>
      <p className="mt-2 text-xl font-semibold tracking-tight">{value}</p>
      {detail ? <p className="mt-2 text-xs opacity-70">{detail}</p> : null}
    </article>
  );
}

export default function FinPlanner() {
  const [inputs, setInputs] = useState<CorpusPlannerInputs>(defaultInputs);
  const [lumpsumOverrides, setLumpsumOverrides] = useState<Record<number, number>>({});
  const [activeTab, setActiveTab] = useState<"expense-budget" | "corpus-planner">("corpus-planner");
  const [isLoadingDefaults, setIsLoadingDefaults] = useState(true);
  const [isSavingDefaults, setIsSavingDefaults] = useState(false);
  const [defaultsError, setDefaultsError] = useState<string | null>(null);
  const [defaultsStatus, setDefaultsStatus] = useState<string | null>(null);
  const inputsDisabled = isLoadingDefaults || isSavingDefaults;

  useEffect(() => {
    let active = true;
    const loadDefaults = async () => {
      try {
        const savedDefaults = await getSavedCorpusPlannerDefaults();
        if (active && savedDefaults) {
          setInputs(savedDefaults.inputs);
          setLumpsumOverrides(savedDefaults.lumpsumOverrides);
        }
      } catch (loadError) {
        console.error(loadError);
        if (active) setDefaultsError("Unable to load Corpus Planner defaults. Using built-in values.");
      } finally {
        if (active) setIsLoadingDefaults(false);
      }
    };

    void loadDefaults();
    return () => {
      active = false;
    };
  }, []);

  const currentYear = new Date().getFullYear();
  const rows = useMemo(() => calculateProjection(inputs, lumpsumOverrides), [inputs, lumpsumOverrides]);
  const finalRow = rows.at(-1);
  const yearsToRetirement = Math.max(0, inputs.retirementAge - inputs.currentAge);
  const retirementYear = inputs.startYear + rows.length;
  const monthlyExpenseAtRetirement = inputs.currentMonthlyExpense * (1 + inputs.inflationPercent / 100) ** yearsToRetirement;
  const annualExpenseAtRetirement = monthlyExpenseAtRetirement * 12;
  const targetCorpus = annualExpenseAtRetirement / Math.max(inputs.withdrawalRatePercent / 100, 0.001);
  const projectedCorpus = finalRow?.projectedCorpus ?? inputs.existingCorpus;
  const surplus = projectedCorpus - targetCorpus;
  const fundingRatioPercent = targetCorpus > 0 ? (projectedCorpus / targetCorpus) * 100 : 0;
  const inflationFactor = 1 + inputs.inflationPercent / 100;
  const expectedRealReturnPercent = inflationFactor > 0
    ? ((1 + inputs.expectedReturnPercent / 100) / inflationFactor - 1) * 100
    : 0;
  const sipEstimate = calculateRequiredSipEstimate({
    projectionRows: rows,
    startYear: inputs.startYear,
    currentYear,
    retirementYear,
    monthlySip: inputs.monthlySip,
    sipStepUpPercent: inputs.sipStepUpPercent,
    existingCorpus: inputs.existingCorpus,
    targetCorpus,
    expectedReturnPercent: inputs.expectedReturnPercent,
  });
  const sipReferenceLabel = sipEstimate.contributionYear === currentYear
    ? "Current-year SIP"
    : `SIP at projection start (${sipEstimate.contributionYear})`;

  const updateInput = (key: keyof CorpusPlannerInputs, value: number) => {
    setInputs((current) => ({ ...current, [key]: value }));
    setDefaultsStatus(null);
  };

  const saveDefaults = async () => {
    if (inputsDisabled) return;
    setIsSavingDefaults(true);
    setDefaultsError(null);
    setDefaultsStatus(null);
    try {
      await saveCorpusPlannerDefaults({ inputs, lumpsumOverrides });
      setDefaultsStatus("Corpus Planner inputs and annual lumpsums saved as your defaults.");
    } catch (saveError) {
      console.error(saveError);
      setDefaultsError("Unable to save Corpus Planner defaults.");
    } finally {
      setIsSavingDefaults(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="inline-flex rounded-xl border border-stone-200 bg-white p-1 shadow-sm dark:border-white/10 dark:bg-white/[0.04]" aria-label="FinPlanner sections">
        <button
          id="expense-budget-tab"
          type="button"
          aria-pressed={activeTab === "expense-budget"}
          aria-controls="expense-budget-panel"
          onClick={() => setActiveTab("expense-budget")}
          className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === "expense-budget"
              ? "bg-stone-950 text-white dark:bg-stone-100 dark:text-stone-950"
              : "text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-white/[0.06]"
          }`}
        >
          Expense/Budget
        </button>
        <button
          id="corpus-planner-tab"
          type="button"
          aria-pressed={activeTab === "corpus-planner"}
          aria-controls="corpus-planner-panel"
          onClick={() => setActiveTab("corpus-planner")}
          className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === "corpus-planner"
              ? "bg-stone-950 text-white dark:bg-stone-100 dark:text-stone-950"
              : "text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-white/[0.06]"
          }`}
        >
          CorpusPlanner
        </button>
      </div>

      <section
        id="expense-budget-panel"
        role="region"
        aria-labelledby="expense-budget-tab"
        hidden={activeTab !== "expense-budget"}
        className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm sm:p-5 dark:border-white/10 dark:bg-white/[0.04]"
      >
        <ExpensePlanner retirementYear={retirementYear} />
      </section>

      <div
        id="corpus-planner-panel"
        role="region"
        aria-labelledby="corpus-planner-tab"
        hidden={activeTab !== "corpus-planner"}
        className="space-y-6"
      >
      <section className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm sm:p-4 dark:border-white/10 dark:bg-white/[0.04]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="max-w-3xl text-sm text-stone-600 dark:text-stone-300">
              Plan yearly SIP step-ups, lumpsum additions, and retirement expense needs in one projection.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300">
              <span className="font-semibold text-stone-950 dark:text-stone-50">{yearsToRetirement}</span> years to retirement
            </div>
            <button
              type="button"
              disabled={inputsDisabled}
              onClick={() => void saveDefaults()}
              className="inline-flex items-center gap-2 rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-white/20 dark:text-stone-200 dark:hover:bg-white/[0.06]"
            >
              <SaveIcon className="h-4 w-4" />
              {isLoadingDefaults ? "Loading defaults..." : isSavingDefaults ? "Saving defaults..." : "Set as default"}
            </button>
          </div>
        </div>
        {defaultsError ? <p role="alert" className="mt-3 text-sm text-rose-700 dark:text-rose-300">{defaultsError}</p> : null}
        {defaultsStatus ? <p role="status" className="mt-3 text-sm text-emerald-700 dark:text-emerald-300">{defaultsStatus}</p> : null}
      </section>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-[360px_1fr]">
          <aside className="min-w-0 rounded-2xl border border-stone-200 bg-white p-3 shadow-sm sm:p-5 lg:row-span-2 dark:border-white/10 dark:bg-white/[0.04]">
          <h3 className="text-base font-semibold text-stone-950 dark:text-stone-50">Inputs</h3>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Start year" help="The first calendar year shown in the projection." value={inputs.startYear} onChange={(value) => updateInput("startYear", value)} disabled={inputsDisabled} />
            <Field label="Retire at" help="The target retirement age and final projection year." value={inputs.retirementAge} onChange={(value) => updateInput("retirementAge", value)} disabled={inputsDisabled} />
            <Field label="Monthly SIP" help="The monthly systematic investment in the first year." value={inputs.monthlySip} onChange={(value) => updateInput("monthlySip", value)} disabled={inputsDisabled} />
            <Field label="SIP step-up" help="The percentage by which Monthly SIP increases each year." value={inputs.sipStepUpPercent} onChange={(value) => updateInput("sipStepUpPercent", value)} suffix="%" disabled={inputsDisabled} />
            <Field label="Existing corpus" help="Your invested balance at the start; it compounds with future contributions." value={inputs.existingCorpus} onChange={(value) => updateInput("existingCorpus", value)} disabled={inputsDisabled} />
            <Field label="Expected return" help="Effective annual return (CAGR). The equivalent monthly rate is (1 + annual return)^(1/12) − 1, so monthly compounding matches the entered annual return." value={inputs.expectedReturnPercent} onChange={(value) => updateInput("expectedReturnPercent", value)} suffix="%" disabled={inputsDisabled} />
            <Field label="Annual lumpsum" help="The default extra yearly investment; each table row can override it." value={inputs.annualLumpsum} onChange={(value) => updateInput("annualLumpsum", value)} disabled={inputsDisabled} />
            <Field label="Monthly expense" help="Your current monthly living expense before inflation." value={inputs.currentMonthlyExpense} onChange={(value) => updateInput("currentMonthlyExpense", value)} disabled={inputsDisabled} />
            <Field label="Inflation" help="The annual rate used to increase projected retirement expenses." value={inputs.inflationPercent} onChange={(value) => updateInput("inflationPercent", value)} suffix="%" disabled={inputsDisabled} />
            <Field label="Withdrawal" help="The annual withdrawal rate used to estimate the target retirement corpus." value={inputs.withdrawalRatePercent} onChange={(value) => updateInput("withdrawalRatePercent", value)} suffix="%" disabled={inputsDisabled} />
          </div>
          </aside>

          <div className="min-w-0 space-y-4">
            <section className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 dark:border-white/10 dark:bg-white/[0.025]">
              <h3 className="text-sm font-semibold uppercase tracking-[0.16em] text-stone-500 dark:text-stone-400">Goal</h3>
              <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <SummaryCard label="Target corpus" help="Annual inflation-adjusted retirement expense divided by the withdrawal rate." value={formatInr(targetCorpus)} />
                <SummaryCard label="Projected corpus" help="Projected end value after all completed SIP periods, monthly compounding, and year-end lumpsums." value={formatInr(projectedCorpus)} />
                <SummaryCard label="Funding ratio" help="Projected corpus ÷ Target corpus × 100. A result of 100% or more means the goal is fully funded." value={formatPercent(fundingRatioPercent, 1)} tone={fundingRatioPercent >= 100 ? "good" : "bad"} />
                <SummaryCard label={surplus >= 0 ? "Projected surplus" : "Projected shortfall"} help="Difference between the projected retirement corpus and target corpus." value={formatInr(Math.abs(surplus))} tone={surplus >= 0 ? "good" : "bad"} />
              </div>
            </section>

            <section className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 dark:border-white/10 dark:bg-white/[0.025]">
              <h3 className="text-sm font-semibold uppercase tracking-[0.16em] text-stone-500 dark:text-stone-400">Required contribution</h3>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                <SummaryCard
                  label={sipReferenceLabel}
                  help={`Scheduled monthly SIP for ${sipEstimate.contributionYear}, after applying the selected annual step-up from the projection start.`}
                  value={`${formatInr(sipEstimate.scheduledMonthlySip)}/month`}
                />
                <SummaryCard
                  label={`Required SIP from ${sipEstimate.contributionYear} with ${inputs.sipStepUpPercent}% annual step-up`}
                  help={`Monthly SIP needed from ${sipEstimate.contributionYear} onward, increasing by the selected annual step-up. Uses the projected opening corpus for that year and excludes future annual lumpsums.`}
                  value={`${formatInr(sipEstimate.requiredStepUpSip)}/month`}
                  detail={`Gap vs scheduled SIP: ${formatInr(sipEstimate.gap)}/month`}
                  tone="good"
                />
                <SummaryCard
                  label={`OR fixed SIP from ${sipEstimate.contributionYear}`}
                  help={`Monthly SIP needed from ${sipEstimate.contributionYear} onward if it never increases. Uses the projected opening corpus for that year and excludes future annual lumpsums.`}
                  value={`${formatInr(sipEstimate.requiredFixedSip)}/month`}
                />
              </div>
            </section>

            <section className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 dark:border-white/10 dark:bg-white/[0.025]">
              <h3 className="text-sm font-semibold uppercase tracking-[0.16em] text-stone-500 dark:text-stone-400">Planning context</h3>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                <SummaryCard label="Total invested" help="Existing Corpus plus all SIP principal and year-end lumpsum contributions through retirement." value={formatInr(finalRow?.totalInvested ?? inputs.existingCorpus)} />
                <SummaryCard label="Monthly expense then" help="Formula: Current monthly expense × (1 + Inflation ÷ 100) ^ (Retirement age − Current age)." value={formatInr(monthlyExpenseAtRetirement)} />
                <SummaryCard label="Expected real return" help="Purchasing-power growth after inflation. Formula: ((1 + Expected return) ÷ (1 + Inflation)) − 1." value={formatPercent(expectedRealReturnPercent)} />
              </div>
            </section>
          </div>

        <section className="col-span-2 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm lg:col-span-1 lg:col-start-2 dark:border-white/10 dark:bg-white/[0.04]">
            <div className="border-b border-stone-200 bg-stone-50 px-4 py-3 dark:border-white/10 dark:bg-white/[0.04]">
              <h3 className="text-base font-semibold text-stone-950 dark:text-stone-50">Yearly projection</h3>
            </div>
            <div className="max-h-[520px] overflow-auto">
              <table className="min-w-[1320px] w-full border-separate border-spacing-0 text-sm">
                <thead className="sticky top-0 z-10 bg-stone-100 text-left text-xs uppercase tracking-[0.14em] text-stone-500 shadow-sm dark:bg-stone-900 dark:text-stone-400">
                  <tr>
                    <HeaderCell label="Year" help="Calendar year for this projection row." className="sticky left-0 z-20 w-24 bg-stone-100 dark:bg-stone-900" />
                    <HeaderCell label="Age" help="Your age at the beginning of this completed age-to-age investment period." className="sticky left-24 z-20 w-20 bg-stone-100 dark:bg-stone-900" />
                    <HeaderCell label="Monthly SIP" help="Monthly SIP after applying yearly step-ups." right />
                    <HeaderCell label="Annual SIP" help="Monthly SIP multiplied by 12." right />
                    <HeaderCell label="SIP corpus" help="Cumulative completed SIP contributions through this investment period, without growth." right />
                    <HeaderCell label="Annual lumpsum" help="Editable extra investment for this year." right />
                    <HeaderCell label="Lumpsum corpus" help="One-time opening Existing Corpus plus cumulative completed year-end lumpsums, without growth." right />
                    <HeaderCell label="Total invested" help="Existing corpus plus all SIP and lumpsum contributions to date." className="!text-[#87d1ff]" right />
                    <HeaderCell label={`${inputs.expectedReturnPercent}% corpus`} help="End-of-period corpus: opening balance compounds monthly, SIPs follow Zerodha beginning-of-month timing, and this row's lumpsum is added at year-end." right />
                    <HeaderCell label="Monthly expense" help="Current monthly expense increased by inflation for this year." right />
                    <HeaderCell label="Annual expense" help="Inflation-adjusted monthly expense multiplied by 12; used to estimate target corpus." right />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => {
                    const isMilestone = row.age === inputs.retirementAge || index === 0 || index % 5 === 0;
                    const isCurrentYear = row.year === currentYear;
                    const stickyCellBackground = isMilestone && !isCurrentYear
                      ? "bg-emerald-50/70 dark:bg-emerald-950/20"
                      : "bg-white dark:bg-stone-950";
                    return (
                      <tr
                        key={row.year}
                        className={`border-t border-stone-100 dark:border-white/10 ${
                          isCurrentYear
                            ? "font-semibold text-amber-600 dark:text-amber-300"
                            : isMilestone
                              ? "bg-emerald-50/70 font-semibold dark:bg-emerald-950/20"
                              : ""
                        }`}
                      >
                        <td className={`sticky left-0 z-[1] w-24 px-3 py-2 ${stickyCellBackground}`}>{row.year}</td>
                        <td className={`sticky left-24 z-[1] w-20 px-3 py-2 ${stickyCellBackground}`}>{row.age}</td>
                        <td className="px-3 py-2 text-right">{formatNumber(row.monthlySip)}</td>
                        <td className="px-3 py-2 text-right">{formatNumber(row.annualSip)}</td>
                        <td className="px-3 py-2 text-right">{formatNumber(row.sipCorpus)}</td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="1000"
                            disabled={inputsDisabled}
                            className="h-8 w-28 rounded-md border border-stone-300 bg-white px-2 text-right text-sm font-medium text-stone-700 outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200 dark:border-white/20 dark:bg-stone-900 dark:text-stone-100 dark:focus:border-stone-300 dark:focus:ring-white/10"
                            value={row.annualLumpsum}
                            onChange={(event) => {
                              const value = clampNumber(event.target.valueAsNumber, 0);
                              setLumpsumOverrides((current) => ({ ...current, [row.year]: Math.max(0, value) }));
                              setDefaultsStatus(null);
                            }}
                            aria-label={`Annual lumpsum for ${row.year}`}
                          />
                        </td>
                        <td className="px-3 py-2 text-right">{formatNumber(row.lumpsumCorpus)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-[#87d1ff]">{formatNumber(row.totalInvested)}</td>
                        <td className="px-3 py-2 text-right">{formatNumber(row.projectedCorpus)}</td>
                        <td className="px-3 py-2 text-right">{formatNumber(row.monthlyExpense)}</td>
                        <td className="px-3 py-2 text-right">{formatNumber(row.annualExpense)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
        </section>
      </section>
      </div>
    </div>
  );
}
