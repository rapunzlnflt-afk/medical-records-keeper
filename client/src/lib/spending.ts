// Medical Spending: yearly totals, deductible and out-of-pocket progress, and
// HSA / FSA / HRA balances. Everything is computed from local records; nothing
// here talks to a server.

import type { MedicalExpense, Patient, SpendingPlan } from "@shared/schema";

export const EXPENSE_CATEGORIES = [
  { value: "doctor", label: "Doctor visit" },
  { value: "specialist", label: "Specialist" },
  { value: "prescription", label: "Prescription" },
  { value: "lab", label: "Lab or imaging" },
  { value: "hospital", label: "Hospital or ER" },
  { value: "urgent", label: "Urgent care" },
  { value: "therapy", label: "Therapy" },
  { value: "dental", label: "Dental" },
  { value: "vision", label: "Vision" },
  { value: "supplies", label: "Supplies or equipment" },
  { value: "otc", label: "Over-the-counter" },
  { value: "travel", label: "Travel for care" },
  { value: "premium", label: "Insurance premium" },
  { value: "other", label: "Other" },
] as const;

export function categoryLabel(value: string): string {
  return EXPENSE_CATEGORIES.find((c) => c.value === value)?.label ?? "Other";
}

/**
 * Most plans don't count dental, vision, over-the-counter items, travel or
 * premiums toward the medical deductible or out-of-pocket max. These are only
 * starting defaults for a new expense; the person can change both switches.
 */
const NOT_TOWARD_PLAN = new Set(["dental", "vision", "otc", "travel", "premium"]);
export function countsTowardPlanByDefault(category: string): boolean {
  return !NOT_TOWARD_PLAN.has(category);
}

export const PAID_FROM = [
  { value: "pocket", label: "My own money" },
  { value: "hsa", label: "HSA" },
  { value: "fsa", label: "FSA" },
  { value: "hra", label: "HRA" },
  { value: "unpaid", label: "Not paid yet" },
] as const;

export function paidFromLabel(value: string): string {
  return PAID_FROM.find((p) => p.value === value)?.label ?? "My own money";
}

export const REIMBURSE_STATUS = [
  { value: "none", label: "Not claiming" },
  { value: "to-submit", label: "Need to submit" },
  { value: "submitted", label: "Submitted, waiting" },
  { value: "reimbursed", label: "Paid back" },
] as const;

export function reimburseLabel(value: string | null | undefined): string {
  return REIMBURSE_STATUS.find((r) => r.value === value)?.label ?? "Not claiming";
}

export type AccountKey = "hsa" | "fsa" | "hra";
export const ACCOUNT_LABEL: Record<AccountKey, string> = { hsa: "HSA", fsa: "FSA", hra: "HRA" };

/**
 * IRS limits by calendar year. HSA limits from Rev. Proc. 2025-19 (2026) and
 * 2026-24 (2027); health FSA limits from Rev. Proc. 2025-32 (2026) and
 * 2026-35 (2027). Add a year here when the IRS announces it; unknown years
 * simply hide the hint.
 */
export const IRS_LIMITS: Record<number, { hsaSelf: number; hsaFamily: number; hsaCatchUp: number; fsa: number; fsaCarryover: number }> = {
  2026: { hsaSelf: 4400, hsaFamily: 8750, hsaCatchUp: 1000, fsa: 3400, fsaCarryover: 680 },
  2027: { hsaSelf: 4500, hsaFamily: 9000, hsaCatchUp: 1000, fsa: 3500, fsaCarryover: 700 },
};

export function hsaLimitFor(plan: SpendingPlan | null): number | null {
  if (!plan?.hsaCoverage) return null;
  const l = IRS_LIMITS[plan.year];
  if (!l) return null;
  return (plan.hsaCoverage === "family" ? l.hsaFamily : l.hsaSelf) + (plan.hsaCatchUp ? l.hsaCatchUp : 0);
}

// ---------- money ----------

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usdWhole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function money(n: number | null | undefined): string {
  return usd.format(n ?? 0);
}
/** Drops cents on whole-dollar amounts ($1,500 rather than $1,500.00). */
export function moneyShort(n: number | null | undefined): string {
  const v = n ?? 0;
  return Number.isInteger(v) ? usdWhole.format(v) : usd.format(v);
}

/** "$1,234.50", "1234.5", "  12 " → number; blank or invalid → null. */
export function parseMoney(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") return Number.isFinite(input) ? round2(input) : null;
  const cleaned = input.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? round2(n) : null;
}
export function moneyInput(n: number | null | undefined): string {
  return n === null || n === undefined ? "" : String(n);
}
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
function sum(list: MedicalExpense[], pick: (e: MedicalExpense) => number = (e) => e.amount || 0): number {
  return round2(list.reduce((t, e) => t + pick(e), 0));
}

// ---------- yearly summary ----------

export interface Progress {
  /** The limit, or null when not set. */
  limit: number | null;
  /** Amount counted so far. */
  counted: number;
  /** Counted amount up to the limit. */
  met: number;
  /** Left before the limit is reached (0 when met). */
  left: number;
  done: boolean;
  /** 0–1 */
  ratio: number;
}

function progress(counted: number, limit: number | null | undefined): Progress {
  const lim = limit && limit > 0 ? limit : null;
  const met = lim === null ? counted : Math.min(counted, lim);
  const left = lim === null ? 0 : round2(Math.max(0, lim - counted));
  return {
    limit: lim,
    counted: round2(counted),
    met: round2(met),
    left,
    done: lim !== null && counted >= lim,
    ratio: lim ? Math.min(1, counted / lim) : 0,
  };
}

export interface AccountSummary {
  key: AccountKey;
  /** Money available for the year (start balance + contributions, election + carryover, or HRA amount). */
  funded: number | null;
  /** Paid straight from the account. */
  spentDirect: number;
  /** Paid back to you from the account. */
  reimbursed: number;
  /** Claims submitted or still to submit. */
  pending: number;
  /** funded − spent − reimbursed − pending (null when not funded). */
  left: number | null;
}

export interface PersonSummary {
  patientId: number;
  total: number;
  deductible: Progress;
  oopMax: Progress;
}

export interface YearSummary {
  year: number;
  count: number;
  total: number;
  byPaidFrom: Record<string, number>;
  insurancePaid: number;
  billed: number;
  byCategory: { value: string; label: string; total: number; count: number }[];
  people: PersonSummary[];
  familyDeductible: Progress;
  familyOopMax: Progress;
  accounts: AccountSummary[];
  /** Expenses paid with your own money that you're claiming but haven't been paid back for. */
  awaiting: MedicalExpense[];
  awaitingTotal: number;
  /** Your own-money costs that aren't being claimed at all. */
  unclaimedPocket: number;
  unpaid: MedicalExpense[];
}

export function summarize(
  year: number,
  expenses: MedicalExpense[],
  plan: SpendingPlan | null,
  patients: Patient[],
): YearSummary {
  const byPaidFrom: Record<string, number> = {};
  for (const p of PAID_FROM) byPaidFrom[p.value] = sum(expenses.filter((e) => (e.paidFrom || "pocket") === p.value));

  const catMap = new Map<string, { total: number; count: number }>();
  for (const e of expenses) {
    const k = EXPENSE_CATEGORIES.some((c) => c.value === e.category) ? e.category : "other";
    const c = catMap.get(k) ?? { total: 0, count: 0 };
    c.total += e.amount || 0;
    c.count += 1;
    catMap.set(k, c);
  }
  const byCategory = Array.from(catMap.entries())
    .map(([value, c]) => ({ value, label: categoryLabel(value), total: round2(c.total), count: c.count }))
    .sort((a, b) => b.total - a.total);

  const people: PersonSummary[] = patients
    .filter((p) => p.id !== undefined)
    .map((p) => {
      const mine = expenses.filter((e) => e.patientId === p.id);
      const pp = plan?.people?.[String(p.id)];
      return {
        patientId: p.id!,
        total: sum(mine),
        deductible: progress(sum(mine.filter((e) => e.towardDeductible)), pp?.deductible),
        oopMax: progress(sum(mine.filter((e) => e.towardOopMax)), pp?.oopMax),
      };
    });

  const accounts: AccountSummary[] = (["hsa", "fsa", "hra"] as AccountKey[]).map((key) => {
    const spentDirect = sum(expenses.filter((e) => e.paidFrom === key));
    const claims = expenses.filter((e) => e.paidFrom === "pocket" && e.reimburseFrom === key);
    const reimbursed = sum(claims.filter((e) => e.reimburseStatus === "reimbursed"));
    const pending = sum(claims.filter((e) => e.reimburseStatus === "to-submit" || e.reimburseStatus === "submitted"));
    let funded: number | null = null;
    if (key === "hsa" && (plan?.hsaContributed != null || plan?.hsaStartBalance != null)) {
      funded = (plan?.hsaStartBalance ?? 0) + (plan?.hsaContributed ?? 0);
    } else if (key === "fsa" && (plan?.fsaElection != null || plan?.fsaCarryover != null)) {
      funded = (plan?.fsaElection ?? 0) + (plan?.fsaCarryover ?? 0);
    } else if (key === "hra" && plan?.hraAmount != null) {
      funded = plan.hraAmount;
    }
    return {
      key,
      funded: funded === null ? null : round2(funded),
      spentDirect,
      reimbursed,
      pending,
      left: funded === null ? null : round2(funded - spentDirect - reimbursed - pending),
    };
  });

  const awaiting = expenses
    .filter((e) => e.paidFrom === "pocket" && e.reimburseFrom && (e.reimburseStatus === "to-submit" || e.reimburseStatus === "submitted"))
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    year,
    count: expenses.length,
    total: sum(expenses),
    byPaidFrom,
    insurancePaid: sum(expenses, (e) => e.insurancePaid ?? 0),
    billed: sum(expenses, (e) => e.billed ?? 0),
    byCategory,
    people,
    familyDeductible: progress(sum(expenses.filter((e) => e.towardDeductible)), plan?.familyDeductible),
    familyOopMax: progress(sum(expenses.filter((e) => e.towardOopMax)), plan?.familyOopMax),
    accounts,
    awaiting,
    awaitingTotal: sum(awaiting),
    unclaimedPocket: sum(expenses.filter((e) => e.paidFrom === "pocket" && !(e.reimburseFrom && e.reimburseStatus && e.reimburseStatus !== "none"))),
    unpaid: expenses.filter((e) => e.paidFrom === "unpaid"),
  };
}

/** Days from today until a "YYYY-MM-DD" date (negative once it's passed). */
export function daysUntil(isoDate: string, today = new Date()): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target.getTime() - start.getTime()) / 86400000);
}

// ---------- export ----------

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function expensesToCsv(expenses: MedicalExpense[], patients: Patient[]): string {
  const name = (id: number) => patients.find((p) => p.id === id)?.name ?? "";
  const header = [
    "Date", "Person", "Description", "Category", "Your share", "Billed", "Insurance paid",
    "Paid from", "Counts toward deductible", "Counts toward out-of-pocket max",
    "Reimburse from", "Reimbursement", "Receipt saved", "Notes",
  ];
  const rows = [...expenses]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => [
      e.date,
      name(e.patientId),
      e.description,
      categoryLabel(e.category),
      (e.amount ?? 0).toFixed(2),
      e.billed != null ? e.billed.toFixed(2) : "",
      e.insurancePaid != null ? e.insurancePaid.toFixed(2) : "",
      paidFromLabel(e.paidFrom),
      e.towardDeductible ? "Yes" : "No",
      e.towardOopMax ? "Yes" : "No",
      e.paidFrom === "pocket" && e.reimburseFrom ? ACCOUNT_LABEL[e.reimburseFrom] : "",
      e.paidFrom === "pocket" && e.reimburseFrom ? reimburseLabel(e.reimburseStatus) : "",
      e.receipt ? "Yes" : "No",
      e.notes ?? "",
    ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
