# FinPlanner Feature

## Purpose

FinPlanner is a finance planning screen for goal-based projections. The first goal is retirement planning using the user's existing Excel-style SIP and lumpsum projection model.

## Initial Defaults and Persistence

- The page is reachable from the hamburger menu as `FinPlanner`.
- Retirement is the initial/default goal.
- The current age is fixed at `39`; the projection starts in `2025` and defaults to retirement at age `58`.
- Default starting monthly SIP is `INR 5,000`, with a `20%` annual step-up.
- Default existing corpus is `INR 450,000`; annual lumpsum defaults to `INR 0`.
- Expected annual return defaults to `10%`, inflation to `8%`, monthly expense to `INR 50,000`, and withdrawal rate to `4%`.
- Corpus Planner inputs and yearly lumpsum overrides load from per-user Supabase defaults when available; otherwise, the built-in values are used.
- **Set as default** saves all Corpus Planner inputs and yearly lumpsum overrides for the signed-in user.
- JSON and Excel backups include saved Corpus Planner defaults and Expense Planner defaults. Replace restores from current backups update these defaults atomically with the rest of the backup; legacy version 1 backups leave planner defaults unchanged because they do not contain them.
- Apply `supabase-corpus-planner-defaults.sql` once in Supabase to create the user-scoped defaults table and row-level access policies.
- Existing Supabase projects must also apply `supabase-atomic-backup-restore.sql` once to enable transaction-safe restores. A fresh setup should run it after `supabase-schema.sql`.

## Calculator Inputs

- Start year
- Current age (currently fixed at `39`)
- Retirement age
- Current monthly SIP
- Annual SIP step-up %
- Existing corpus
- Expected annual return %
- Default annual lumpsum (each projection year remains independently editable)
- Current monthly expense
- Inflation %
- Retirement withdrawal rate %

## Projection Columns

- Year
- Age
- Monthly SIP
- Annual SIP
- SIP corpus
- Annual lumpsum
- Lumpsum corpus
- Total invested
- Projected corpus
- Monthly expense
- Annual expense

## Formulas

- Table rows represent completed age-to-age investment periods, not future plans.
- Existing Corpus is a one-time opening balance representing investments made before the first projection period.
- The age `39` row represents the completed age `39` to `40` period and includes that period's SIPs, year-end lumpsum, and end-of-period corpus.
- Rows continue through age `57`, which represents the completed age `57` to `58` period. Retirement age `58` is the resulting summary snapshot, not another contribution row.
- A projection from age `39` to `58` therefore contains `19` investment rows and exactly `19` growth periods.
- `annualSip = monthlySip * 12` and `monthlySip` increases each investment year by the annual SIP step-up percentage.
- Expected annual return is treated as an effective annual return (CAGR), with `monthlyRate = (1 + expectedAnnualReturn)^(1/12) - 1`, and SIPs are beginning-of-month contributions.
- The future value of 12 monthly SIPs for one year is `monthlySip * (((1 + monthlyRate)^12 - 1) / monthlyRate) * (1 + monthlyRate)`.
- The prior corpus compounds for 12 months using `(1 + monthlyRate)^12`.
- The annual lumpsum is added at year-end after growth, so it receives no return during that same year.
- Each row's end-of-period corpus is `priorCorpus * (1 + monthlyRate)^12 + SIP future value + year-end lumpsum`.
- Monthly expense is current monthly expense inflated for each row's starting age; annual expense is monthly expense multiplied by 12.
- Retirement expense is inflated through the full number of years to retirement, and retirement target corpus is that annual expense divided by withdrawal rate.
- Surplus or shortfall is projected corpus at retirement minus target corpus.
- Required SIP estimates start from the later of the current calendar year and projection start year. They use the projected opening corpus and scheduled SIP for that year, with annual step-ups applied from the projection start; future annual lumpsums are excluded.
- Required SIP estimates use the same Zerodha beginning-of-month monthly-compounding convention.
- The required-contribution section shows the scheduled SIP for the current year, the required step-up SIP from the current year, and the alternative fixed monthly SIP. Estimates use the projected opening corpus and exclude future annual lumpsums.
- Funding ratio is `projected corpus / target corpus * 100`; 100% or more means the target is fully funded.
- Expected real return accounts for inflation: `((1 + expected return) / (1 + inflation)) - 1`.

## UI Changes

- Add `FinPlanner` under the hamburger menu beside `Plans` and `Reading`.
- Add `/finplanner` route.
- Add a dedicated `FinPlanner` page with:
  - retirement goal heading
  - editable inputs for the start year, retirement age, SIP, returns, expenses, and annual lumpsum
  - a **Set as default** action that saves all inputs and yearly lumpsum overrides
  - independently editable annual-lumpsum values in the projection table
  - grouped summary cards:
    - **Goal:** target corpus, projected corpus, funding ratio, and projected surplus or shortfall
    - **Required contribution:** current SIP, required step-up SIP (including today's gap), and fixed-SIP alternative
    - **Planning context:** total invested, monthly expense at retirement, and expected real return
  - a horizontally scrollable, sticky-header year-by-year projection table for smaller screens

## Follow-ups

- The Expense Planner has editable custom expense names alongside supported categories, frequencies, per-row inflation rates, expense types, and active flags. Rows excluded from retirement are labeled beneath their expense type. Essential totals are derived solely from the **Essential** expense type.
- Expense **Amount** is entered per occurrence; the static **Monthly equivalent** is calculated from amount and frequency.
- The Expense Planner uses a compact, content-sized table that scrolls horizontally when needed.
- Each expense row has an editable annual inflation rate. The table shows its monthly equivalent inflated from the entered amount through the Corpus Planner's retirement year, and the bottom breakdown shows current and projected monthly totals by expense type. Existing total living expense, investment, and cash-outflow summaries remain.
- Saved rows created before the separate essential checkbox was removed are normalized on load: previously checked rows become type **Essential**, and the legacy checkbox field is omitted from subsequent saves.
- Monthly living expenses, monthly investments, and total monthly cash outflow are calculated separately; SIP and lumpsum contributions remain classified as investments.
- Expense data and CRUD / validation utilities are kept separate from the UI.
- Expense rows load from per-user Supabase defaults when saved; saving a row (including a new row) or deleting one automatically saves the full list. **Set as default** remains available for other in-memory changes, such as active toggles. Built-in source defaults remain the fallback for users without saved defaults.
- Apply `supabase-expense-planner-defaults.sql` once in Supabase to create the user-scoped defaults table and row-level access policies.
- Saved scenarios for Retirement, House, Education, Travel, and custom goals.
- Compare multiple return assumptions.
- Add charts for projected corpus vs target corpus.
- Add export/import to keep parity with spreadsheet workflows.
