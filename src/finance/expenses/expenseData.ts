import {
  EXPENSE_CATEGORIES,
  EXPENSE_FREQUENCIES,
  EXPENSE_TYPES,
} from "./expenseTypes";
import type { ExpenseCategory, ExpenseFrequency, ExpenseItem, ExpenseType } from "./expenseTypes";

export function createExpenseItem(id: string, startYear: number): ExpenseItem {
  return {
    id,
    name: "",
    category: "Other",
    monthlyAmount: 0,
    frequency: "monthly",
    inflationRate: 7,
    expenseType: "discretionary",
    retirementIncluded: true,
    startYear,
    notes: "",
    active: true,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type StoredExpenseItem = ExpenseItem & { essential?: boolean };

function isExpenseItem(value: unknown): value is StoredExpenseItem {
  if (!isRecord(value)) return false;
  const optionalNumberIsValid = (key: string) =>
    value[key] === undefined || (typeof value[key] === "number" && Number.isFinite(value[key]));

  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.name === "string" &&
    value.name.trim().length > 0 &&
    EXPENSE_CATEGORIES.includes(value.category as ExpenseCategory) &&
    typeof value.monthlyAmount === "number" &&
    Number.isFinite(value.monthlyAmount) &&
    value.monthlyAmount >= 0 &&
    EXPENSE_FREQUENCIES.includes(value.frequency as ExpenseFrequency) &&
    optionalNumberIsValid("annualAmount") &&
    (value.annualAmount === undefined || (typeof value.annualAmount === "number" && value.annualAmount >= 0)) &&
    optionalNumberIsValid("projectionBaseAmount") &&
    (value.projectionBaseAmount === undefined || (typeof value.projectionBaseAmount === "number" && value.projectionBaseAmount >= 0)) &&
    typeof value.inflationRate === "number" &&
    Number.isFinite(value.inflationRate) &&
    value.inflationRate >= 0 &&
    EXPENSE_TYPES.includes(value.expenseType as ExpenseType) &&
    (value.essential === undefined || typeof value.essential === "boolean") &&
    typeof value.retirementIncluded === "boolean" &&
    typeof value.startYear === "number" &&
    Number.isInteger(value.startYear) &&
    optionalNumberIsValid("endYear") &&
    (value.endYear === undefined ||
      (typeof value.endYear === "number" && Number.isInteger(value.endYear) && value.endYear >= value.startYear)) &&
    typeof value.notes === "string" &&
    typeof value.active === "boolean"
  );
}

export function parseExpenseDefaults(value: unknown): ExpenseItem[] {
  if (!Array.isArray(value)) {
    throw new Error("Saved expense defaults are not a list.");
  }

  const expenses: ExpenseItem[] = [];
  const ids = new Set<string>();
  for (const [index, expense] of value.entries()) {
    if (!isExpenseItem(expense)) {
      throw new Error(`Saved expense default ${index + 1} is invalid.`);
    }
    if (ids.has(expense.id)) {
      throw new Error(`Saved expense defaults contain a duplicate id: ${expense.id}.`);
    }
    ids.add(expense.id);
    const { essential: legacyEssential, ...currentExpense } = expense;
    expenses.push({
      ...currentExpense,
      expenseType: legacyEssential ? "essential" : expense.expenseType,
    });
  }
  return expenses;
}

export function validateExpense(expense: ExpenseItem): string | null {
  if (!expense.name.trim()) {
    return "Expense name is required.";
  }
  if (!Number.isFinite(expense.monthlyAmount) || expense.monthlyAmount < 0) {
    return "Amount must be a valid non-negative number.";
  }
  if (!Number.isFinite(expense.inflationRate) || expense.inflationRate < 0) {
    return "Inflation must be a valid non-negative percentage.";
  }
  if (!EXPENSE_CATEGORIES.some((category) => category === expense.category)) {
    return "Choose a supported category.";
  }
  if (!EXPENSE_FREQUENCIES.includes(expense.frequency)) {
    return "Choose a supported frequency.";
  }
  if (!EXPENSE_TYPES.includes(expense.expenseType)) {
    return "Choose a supported expense type.";
  }
  return null;
}

export function addExpense(expenses: readonly ExpenseItem[], expense: ExpenseItem): ExpenseItem[] {
  return [expense, ...expenses];
}

export function updateExpense(expenses: readonly ExpenseItem[], updatedExpense: ExpenseItem): ExpenseItem[] {
  return expenses.map((expense) => expense.id === updatedExpense.id ? updatedExpense : expense);
}

export function deleteExpense(expenses: readonly ExpenseItem[], expenseId: string): ExpenseItem[] {
  return expenses.filter((expense) => expense.id !== expenseId);
}
