import { useEffect, useMemo, useState } from "react";
import { Pencil, Save as SaveIcon, Trash2 } from "lucide-react";
import {
  addExpense,
  createExpenseItem,
  deleteExpense,
  updateExpense,
  validateExpense,
} from "@/finance/expenses/expenseData";
import { createDefaultExpenses } from "@/finance/expenses/defaultExpenses";
import {
  calculateCurrentBudget,
  calculateExpenseAmounts,
  calculateExpenseTypeMonthlyTotals,
  projectExpenseFromCurrentAmount,
} from "@/finance/expenses/expenseCalculations";
import { getSavedExpenseDefaults, saveExpenseDefaults } from "@/lib/db";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_FREQUENCIES,
  EXPENSE_TYPES,
} from "@/finance/expenses/expenseTypes";
import type { ExpenseCategory, ExpenseFrequency, ExpenseItem, ExpenseType } from "@/finance/expenses/expenseTypes";

const currentYear = new Date().getFullYear();
const occurrencesPerYear: Record<ExpenseFrequency, number> = {
  monthly: 12,
  quarterly: 4,
  "half-yearly": 2,
  annual: 1,
  "one-time": 1,
};
const inputClass =
  "h-9 min-w-0 rounded-lg border border-stone-300 bg-white px-2 text-sm text-stone-700 focus:border-stone-500 focus:outline-none focus:ring-2 focus:ring-stone-200 dark:border-white/20 dark:bg-stone-900 dark:text-stone-100 dark:focus:border-stone-300 dark:focus:ring-white/10";
const formatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function formatMoney(value: number) {
  return formatter.format(value);
}

function formatLabel(value: string) {
  if (value === "one-time") return "One-time";
  if (value === "half-yearly") return "Half-yearly";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function ExpensePlanner({ retirementYear }: { retirementYear: number }) {
  const [expenses, setExpenses] = useState<ExpenseItem[]>(() => createDefaultExpenses(currentYear));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExpenseItem | null>(null);
  const [isNewExpense, setIsNewExpense] = useState(false);
  const [isLoadingDefaults, setIsLoadingDefaults] = useState(true);
  const [isSavingDefaults, setIsSavingDefaults] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const budget = useMemo(() => calculateCurrentBudget(expenses, currentYear), [expenses]);
  const expenseTypeTotals = useMemo(
    () => calculateExpenseTypeMonthlyTotals(expenses, currentYear, retirementYear),
    [expenses, retirementYear],
  );

  useEffect(() => {
    let active = true;
    const loadDefaults = async () => {
      try {
        const savedDefaults = await getSavedExpenseDefaults();
        if (active && savedDefaults) setExpenses(savedDefaults);
      } catch (loadError) {
        console.error(loadError);
        if (active) setError("Unable to load saved expense defaults. Showing built-in defaults.");
      } finally {
        if (active) setIsLoadingDefaults(false);
      }
    };
    void loadDefaults();
    return () => {
      active = false;
    };
  }, []);

  const beginAdd = () => {
    const expense = createExpenseItem(crypto.randomUUID(), currentYear);
    setExpenses((current) => addExpense(current, expense));
    setEditingId(expense.id);
    setDraft(expense);
    setIsNewExpense(true);
    setError(null);
    setStatus(null);
  };

  const beginEdit = (expense: ExpenseItem) => {
    setEditingId(expense.id);
    setDraft({ ...expense });
    setIsNewExpense(false);
    setError(null);
    setStatus(null);
  };

  const cancelEdit = () => {
    if (isNewExpense && editingId) {
      setExpenses((current) => deleteExpense(current, editingId));
    }
    setEditingId(null);
    setDraft(null);
    setIsNewExpense(false);
    setError(null);
  };

  const updateDraft = <K extends keyof ExpenseItem>(key: K, value: ExpenseItem[K]) => {
    setDraft((current) => current ? { ...current, [key]: value } : current);
  };

  const persistDefaults = async (
    rows: readonly ExpenseItem[],
    successMessage: string,
    errorMessage: string,
  ) => {
    setIsSavingDefaults(true);
    setError(null);
    setStatus(null);
    try {
      await saveExpenseDefaults(rows);
      setStatus(successMessage);
    } catch (saveError) {
      console.error(saveError);
      setError(errorMessage);
    } finally {
      setIsSavingDefaults(false);
    }
  };

  const saveExpense = async () => {
    if (!draft || isLoadingDefaults || isSavingDefaults) return;
    const validationError = validateExpense(draft);
    if (validationError) {
      setError(validationError);
      return;
    }
    try {
      calculateExpenseAmounts(draft);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Enter a valid amount.");
      return;
    }
    const savedExpense = { ...draft, name: draft.name.trim() };
    const updatedExpenses = updateExpense(expenses, savedExpense);
    setExpenses(updatedExpenses);
    setEditingId(null);
    setDraft(null);
    setIsNewExpense(false);
    await persistDefaults(
      updatedExpenses,
      "Expense saved and defaults updated.",
      "Expense saved locally, but defaults could not be updated.",
    );
  };

  const removeExpense = async (expenseId: string) => {
    if (isLoadingDefaults || isSavingDefaults) return;
    const updatedExpenses = deleteExpense(expenses, expenseId);
    setExpenses(updatedExpenses);
    if (editingId === expenseId) {
      setEditingId(null);
      setDraft(null);
      setIsNewExpense(false);
    }
    await persistDefaults(
      updatedExpenses,
      "Expense deleted and defaults updated.",
      "Expense deleted locally, but defaults could not be updated.",
    );
  };

  const toggleActive = (expense: ExpenseItem) => {
    setExpenses((current) => updateExpense(current, { ...expense, active: !expense.active }));
    setStatus(null);
  };

  const saveDefaults = async () => {
    if (isLoadingDefaults || isSavingDefaults || editingId !== null) return;
    await persistDefaults(expenses, "Current expense rows saved as your defaults.", "Unable to save expense defaults.");
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-stone-950 dark:text-stone-50">Expense Planner</h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isLoadingDefaults || isSavingDefaults || editingId !== null}
            onClick={() => void saveDefaults()}
            className="inline-flex items-center gap-2 rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-white/20 dark:text-stone-200 dark:hover:bg-white/[0.06]"
          >
            <SaveIcon className="h-4 w-4" />
            {isSavingDefaults ? "Saving defaults..." : "Set as default"}
          </button>
          <button
            type="button"
            disabled={isLoadingDefaults || isSavingDefaults || editingId !== null}
            onClick={beginAdd}
            className="rounded-lg bg-stone-950 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50 dark:bg-stone-100 dark:text-stone-950 dark:hover:bg-white"
          >
            Add expense
          </button>
        </div>
      </header>

      {error ? <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p> : null}
      {status ? <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{status}</p> : null}
      {isLoadingDefaults ? <p className="text-sm text-stone-500 dark:text-stone-400">Loading saved expense defaults...</p> : null}

      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
        <div className="overflow-x-auto">
          <table className="w-max border-collapse text-sm">
            <thead className="whitespace-nowrap bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500 dark:bg-stone-900 dark:text-stone-400">
              <tr>
                <th className="px-3 py-2">Expense name / category</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="px-3 py-2">Frequency</th>
                <th className="px-3 py-2 text-right">Monthly equivalent</th>
                <th className="px-3 py-2 text-right">Inflation %</th>
                <th className="px-3 py-2 text-right">Monthly at {retirementYear}</th>
                <th className="px-3 py-2">Expense type</th>
                <th className="px-3 py-2 text-center">Active?</th>
                <th className="px-3 py-2">Notes</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((expense) => {
                const isEditing = editingId === expense.id && draft !== null;
                const row = isEditing ? draft : expense;
                const retirementExcluded = !row.retirementIncluded || row.expenseType === "investment";
                const monthlyEquivalent = row.monthlyAmount * occurrencesPerYear[row.frequency] / 12;
                const validMonthlyEquivalent = Number.isFinite(monthlyEquivalent) && monthlyEquivalent >= 0
                  ? monthlyEquivalent
                  : null;
                const annualAmount = row.monthlyAmount * occurrencesPerYear[row.frequency];
                const inflationFactor = (1 + row.inflationRate / 100) ** Math.max(0, retirementYear - currentYear);
                const hasValidProjectionInput =
                  validateExpense(row) === null &&
                  Number.isFinite(annualAmount) &&
                  Number.isFinite(inflationFactor) &&
                  Number.isFinite(annualAmount * inflationFactor);
                const retirementProjection = hasValidProjectionInput
                  ? projectExpenseFromCurrentAmount(row, retirementYear, currentYear)
                  : null;

                return (
                  <tr key={expense.id} className={`border-t border-stone-100 align-middle dark:border-white/10 ${expense.active ? "" : "opacity-55"}`}>
                    <td className="px-3 py-2">
                      {isEditing ? (
                        <div className="space-y-1">
                          <input
                            aria-label="Expense name"
                            className={`${inputClass} w-48`}
                            value={row.name}
                            onChange={(event) => updateDraft("name", event.currentTarget.value)}
                            placeholder="e.g. Gym membership"
                          />
                          <select
                            aria-label="Category"
                            className={`${inputClass} w-48`}
                            value={row.category}
                            onChange={(event) => updateDraft("category", event.currentTarget.value as ExpenseCategory)}
                          >
                            {EXPENSE_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
                          </select>
                        </div>
                      ) : (
                        <div>
                          <span className="font-medium text-stone-900 dark:text-stone-100">{expense.name}</span>
                          <span className="block text-xs text-stone-500 dark:text-stone-400">{expense.category}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {isEditing ? (
                        <input
                          aria-label="Amount"
                          type="number"
                          min="0"
                          step="100"
                          className={`${inputClass} w-28 text-right`}
                          value={Number.isFinite(row.monthlyAmount) ? row.monthlyAmount : ""}
                          onChange={(event) => {
                            const value = event.currentTarget.valueAsNumber;
                            if (Number.isFinite(value)) updateDraft("monthlyAmount", value);
                          }}
                        />
                      ) : formatMoney(expense.monthlyAmount)}
                    </td>
                    <td className="px-3 py-2">
                      {isEditing ? (
                        <select
                          aria-label="Frequency"
                          className={`${inputClass} w-28`}
                          value={row.frequency}
                          onChange={(event) => updateDraft("frequency", event.currentTarget.value as ExpenseFrequency)}
                        >
                          {EXPENSE_FREQUENCIES.map((frequency) => <option key={frequency} value={frequency}>{formatLabel(frequency)}</option>)}
                        </select>
                      ) : formatLabel(expense.frequency)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {validMonthlyEquivalent === null ? "—" : formatMoney(validMonthlyEquivalent)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {isEditing ? (
                        <input
                          aria-label={`${row.name || "Expense"} inflation rate`}
                          type="number"
                          min="0"
                          step="0.1"
                          className={`${inputClass} w-20 text-right`}
                          value={Number.isFinite(row.inflationRate) ? row.inflationRate : ""}
                          onChange={(event) => {
                            const value = event.currentTarget.valueAsNumber;
                            if (Number.isFinite(value)) updateDraft("inflationRate", value);
                          }}
                        />
                      ) : `${expense.inflationRate}%`}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {retirementProjection
                        ? formatMoney(retirementProjection.projectedMonthlyAmount)
                        : "—"}
                    </td>
                    <td className="px-3 py-2">
                      <div>
                        {isEditing ? (
                          <select
                            aria-label="Expense type"
                            className={`${inputClass} w-32`}
                            value={row.expenseType}
                            onChange={(event) => {
                              const expenseType = event.currentTarget.value as ExpenseType;
                              updateDraft("expenseType", expenseType);
                            }}
                          >
                            {EXPENSE_TYPES.map((type) => <option key={type} value={type}>{formatLabel(type)}</option>)}
                          </select>
                        ) : <span>{formatLabel(expense.expenseType)}</span>}
                        {retirementExcluded ? (
                          <span className="block text-xs text-stone-500 dark:text-stone-400">Retirement excluded</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <input
                        aria-label={`${expense.name} active`}
                        type="checkbox"
                        checked={expense.active}
                        disabled={isEditing || isLoadingDefaults || isSavingDefaults}
                        onChange={() => toggleActive(expense)}
                      />
                    </td>
                    <td className="px-3 py-2">
                      {isEditing ? (
                        <input
                          aria-label="Notes"
                          className={`${inputClass} w-36`}
                          value={row.notes}
                          onChange={(event) => updateDraft("notes", event.currentTarget.value)}
                        />
                      ) : <span className="block max-w-36 truncate" title={expense.notes}>{expense.notes || "—"}</span>}
                    </td>
                    <td className="px-3 py-2">
                      {isEditing ? (
                        <div className="flex gap-1">
                          <button type="button" disabled={isLoadingDefaults || isSavingDefaults} onClick={saveExpense} className="rounded-md bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-900 disabled:opacity-50 dark:bg-emerald-900/50 dark:text-emerald-100">Save</button>
                          <button type="button" onClick={cancelEdit} className="rounded-md px-2 py-1 text-xs text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-white/[0.06]">Cancel</button>
                        </div>
                      ) : (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={editingId !== null || isLoadingDefaults || isSavingDefaults}
                            onClick={() => beginEdit(expense)}
                            className="grid h-7 w-7 place-items-center rounded-md text-sky-700 hover:bg-sky-50 disabled:opacity-50 dark:text-sky-200 dark:hover:bg-sky-400/10"
                            aria-label={`Edit ${expense.name}`}
                            title="Edit"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={editingId !== null || isLoadingDefaults || isSavingDefaults}
                            onClick={() => removeExpense(expense.id)}
                            className="grid h-7 w-7 place-items-center rounded-md text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-200 dark:hover:bg-rose-400/10"
                            aria-label={`Delete ${expense.category}`}
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {expenses.length === 0 ? (
                <tr><td colSpan={10} className="px-4 py-8 text-center text-sm text-stone-500">No expenses yet. Add one to begin.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="Monthly totals" className="grid gap-2 sm:grid-cols-3">
        <article className="rounded-xl border border-stone-200 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
          <h3 className="text-xs font-medium uppercase tracking-wide text-stone-500 dark:text-stone-400">Total monthly expenses</h3>
          <p className="mt-1 text-lg font-semibold text-stone-950 dark:text-stone-50">{formatMoney(budget.totalCurrentLivingExpense.monthlyAmount)}</p>
        </article>
        <article className="rounded-xl border border-stone-200 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
          <h3 className="text-xs font-medium uppercase tracking-wide text-stone-500 dark:text-stone-400">Total monthly investments</h3>
          <p className="mt-1 text-lg font-semibold text-stone-950 dark:text-stone-50">{formatMoney(budget.totalInvestmentContribution.monthlyAmount)}</p>
        </article>
        <article className="rounded-xl border border-stone-200 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
          <h3 className="text-xs font-medium uppercase tracking-wide text-stone-500 dark:text-stone-400">Total monthly cash outflow</h3>
          <p className="mt-1 text-lg font-semibold text-stone-950 dark:text-stone-50">{formatMoney(budget.totalCurrentExpense.monthlyAmount)}</p>
        </article>
      </section>

      <section aria-label="Monthly totals by expense type" className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
        <div className="border-b border-stone-200 px-4 py-3 dark:border-white/10">
          <h3 className="text-sm font-semibold text-stone-950 dark:text-stone-50">Monthly totals by expense type</h3>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Inflated from the current amount using each row&apos;s rate through {retirementYear}.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500 dark:bg-stone-900 dark:text-stone-400">
              <tr>
                <th className="px-3 py-2">Expense type</th>
                <th className="px-3 py-2 text-right">Current monthly equivalent</th>
                <th className="px-3 py-2 text-right">Monthly at {retirementYear}</th>
              </tr>
            </thead>
            <tbody>
              {expenseTypeTotals.map((totals) => (
                <tr key={totals.expenseType} className="border-t border-stone-100 dark:border-white/10">
                  <td className="px-3 py-2">{formatLabel(totals.expenseType)}</td>
                  <td className="px-3 py-2 text-right">{formatMoney(totals.current.monthlyAmount)}</td>
                  <td className="px-3 py-2 text-right">{formatMoney(totals.projected.monthlyAmount)}</td>
                </tr>
              ))}
              <tr className="border-t border-stone-200 font-semibold dark:border-white/20">
                <td className="px-3 py-2">All expense types</td>
                <td className="px-3 py-2 text-right">
                  {formatMoney(expenseTypeTotals.reduce((total, item) => total + item.current.monthlyAmount, 0))}
                </td>
                <td className="px-3 py-2 text-right">
                  {formatMoney(expenseTypeTotals.reduce((total, item) => total + item.projected.monthlyAmount, 0))}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default ExpensePlanner;
