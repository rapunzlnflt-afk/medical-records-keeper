import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { format, parseISO } from "date-fns";
import {
  ArrowLeft, Plus, Wallet, Settings2, Printer, FileSpreadsheet, ChevronDown, Receipt,
  Camera, Trash2, Clock, AlertTriangle, CheckCircle2, MoreHorizontal, Copy,
} from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { usePatient } from "@/lib/patient-context";
import { useMax } from "@/lib/plan";
import { MaxLockCard } from "@/components/max-lock";
import { PersonAvatar } from "@/components/person-chip";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import {
  getExpensesForYear, getExpenseYears, createExpense, updateExpense, deleteExpense,
  getSpendingPlan, saveSpendingPlan,
} from "@/lib/db";
import {
  EXPENSE_CATEGORIES, PAID_FROM, REIMBURSE_STATUS, ACCOUNT_LABEL, IRS_LIMITS,
  categoryLabel, paidFromLabel, reimburseLabel, countsTowardPlanByDefault,
  money, moneyShort, parseMoney, moneyInput, summarize, hsaLimitFor, daysUntil,
  expensesToCsv, escapeHtml, type Progress, type AccountKey, type YearSummary,
} from "@/lib/spending";
import { fileToStorableDataUrl, IMAGE_UPLOAD_ACCEPT, IMAGE_READ_ERROR } from "@/lib/image";
import { saveJsonBackup, isIosLike } from "@/lib/save-backup";
import type { MedicalExpense, Patient, SpendingPlan } from "@shared/schema";

const DIALOG_CLASS =
  "p-0 sm:p-0 gap-0 max-w-none w-screen h-[100dvh] max-h-[100dvh] rounded-none border-0 left-0 right-0 top-0 translate-x-0 translate-y-0 " +
  "sm:left-[50%] sm:top-[50%] sm:translate-x-[-50%] sm:translate-y-[-50%] sm:w-[min(640px,calc(100vw-2rem))] sm:max-w-[640px] sm:h-auto sm:max-h-[90vh] sm:rounded-xl sm:border " +
  "overflow-hidden flex flex-col";

const labelClass = "text-base font-body font-semibold text-foreground";
const controlClass = "h-12 text-base";
const selectClass =
  "flex h-12 w-full max-w-full rounded-md border border-[hsl(var(--field-border))] bg-[hsl(var(--field))] px-3 py-2 text-base shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="shadcn-card rounded-xl border bg-card">
      <header className="px-4 sm:px-5 pt-4 pb-1">
        <h3 className="font-heading text-lg font-semibold leading-tight">{title}</h3>
        {description && <p className="text-sm text-muted-foreground mt-1">{description}</p>}
      </header>
      <div className="px-4 sm:px-5 pb-5 pt-3 space-y-4">{children}</div>
    </section>
  );
}

function MoneyField({ id, label, value, onChange, placeholder, testId, hint }: {
  id: string; label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; testId?: string; hint?: string;
}) {
  return (
    <div className="space-y-2 min-w-0">
      <Label htmlFor={id} className={labelClass}>{label}</Label>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base text-muted-foreground">$</span>
        <Input
          id={id}
          inputMode="decimal"
          className={`${controlClass} pl-7`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder ?? "0.00"}
          data-testid={testId}
        />
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Footer({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="sticky bottom-0 left-0 right-0 border-t bg-card/95 backdrop-blur px-4 sm:px-6 py-3 flex flex-col-reverse sm:flex-row gap-2 sm:gap-3 sm:justify-end"
      style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.75rem)" }}
    >
      {children}
    </div>
  );
}

// ==================== Expense form ====================

interface ExpenseDraft {
  patientId: number;
  date: string;
  description: string;
  category: string;
  amount: string;
  billed: string;
  insurancePaid: string;
  paidFrom: string;
  towardDeductible: boolean;
  towardOopMax: boolean;
  /** True once the person flips either switch, so a category change stops resetting them. */
  countsTouched: boolean;
  reimburseFrom: string;
  reimburseStatus: string;
  receipt: string | null;
  notes: string;
}

function draftFrom(e: Partial<MedicalExpense> | undefined, patientId: number): ExpenseDraft {
  const category = e?.category ?? "doctor";
  const counts = countsTowardPlanByDefault(category);
  return {
    patientId: e?.patientId ?? patientId,
    date: e?.date ?? todayIso(),
    description: e?.description ?? "",
    category,
    amount: moneyInput(e?.amount),
    billed: moneyInput(e?.billed),
    insurancePaid: moneyInput(e?.insurancePaid),
    paidFrom: e?.paidFrom ?? "pocket",
    towardDeductible: e?.towardDeductible ?? counts,
    towardOopMax: e?.towardOopMax ?? counts,
    countsTouched: e?.id !== undefined,
    reimburseFrom: e?.reimburseFrom ?? "",
    reimburseStatus: e?.reimburseStatus ?? "to-submit",
    receipt: e?.receipt ?? null,
    notes: e?.notes ?? "",
  };
}

function ExpenseForm({ initial, patients, onSubmit, onCancel, onDelete, saving }: {
  initial: ExpenseDraft;
  patients: Patient[];
  onSubmit: (data: Omit<MedicalExpense, "id" | "createdAt">) => void;
  onCancel: () => void;
  onDelete?: () => void;
  saving: boolean;
}) {
  const [d, setD] = useState<ExpenseDraft>(initial);
  const [showBilled, setShowBilled] = useState(Boolean(initial.billed || initial.insurancePaid));
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const amount = parseMoney(d.amount);
  const canSave = Boolean(d.date) && d.description.trim().length > 0 && amount !== null;

  const setCategory = (category: string) => {
    setD((cur) => {
      if (cur.countsTouched) return { ...cur, category };
      const counts = countsTowardPlanByDefault(category);
      return { ...cur, category, towardDeductible: counts, towardOopMax: counts };
    });
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const url = await fileToStorableDataUrl(file);
      setD((cur) => ({ ...cur, receipt: url }));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : IMAGE_READ_ERROR);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const submit = () => {
    if (!canSave) return;
    const claiming = d.paidFrom === "pocket" && d.reimburseFrom;
    onSubmit({
      patientId: d.patientId,
      date: d.date,
      description: d.description.trim(),
      category: d.category,
      amount: amount!,
      billed: parseMoney(d.billed),
      insurancePaid: parseMoney(d.insurancePaid),
      paidFrom: d.paidFrom,
      towardDeductible: d.towardDeductible,
      towardOopMax: d.towardOopMax,
      reimburseFrom: claiming ? (d.reimburseFrom as AccountKey) : null,
      reimburseStatus: claiming ? d.reimburseStatus : null,
      receipt: d.receipt,
      notes: d.notes.trim() || null,
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 py-5 space-y-5 bg-muted/20">
        <Section title="What was it?">
          {patients.length > 1 && (
            <div className="space-y-2">
              <Label htmlFor="exp-person" className={labelClass}>Who it was for</Label>
              <select
                id="exp-person"
                className={selectClass}
                value={d.patientId}
                onChange={(e) => setD({ ...d, patientId: Number(e.target.value) })}
                data-testid="select-expense-person"
              >
                {patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="exp-desc" className={labelClass}>Description</Label>
            <Input
              id="exp-desc"
              className={controlClass}
              value={d.description}
              onChange={(e) => setD({ ...d, description: e.target.value })}
              placeholder="Office visit with Dr. Patel"
              data-testid="input-expense-description"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2 min-w-0">
              <Label htmlFor="exp-date" className={labelClass}>Date of service</Label>
              <Input
                id="exp-date"
                type="date"
                className={`${controlClass} appearance-none min-w-0 max-w-full`}
                value={d.date}
                onChange={(e) => setD({ ...d, date: e.target.value })}
                data-testid="input-expense-date"
              />
            </div>
            <div className="space-y-2 min-w-0">
              <Label htmlFor="exp-cat" className={labelClass}>Category</Label>
              <select
                id="exp-cat"
                className={selectClass}
                value={d.category}
                onChange={(e) => setCategory(e.target.value)}
                data-testid="select-expense-category"
              >
                {EXPENSE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
          </div>
        </Section>

        <Section title="Cost" description="Your share is what you paid or still owe after insurance.">
          <MoneyField id="exp-amount" label="Your share" value={d.amount} onChange={(v) => setD({ ...d, amount: v })} testId="input-expense-amount" />
          {showBilled ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <MoneyField id="exp-billed" label="Billed (optional)" value={d.billed} onChange={(v) => setD({ ...d, billed: v })} testId="input-expense-billed" />
              <MoneyField id="exp-ins" label="Insurance paid (optional)" value={d.insurancePaid} onChange={(v) => setD({ ...d, insurancePaid: v })} testId="input-expense-insurance" />
            </div>
          ) : (
            <button type="button" className="text-sm font-semibold text-primary" onClick={() => setShowBilled(true)} data-testid="button-show-billed">
              + Add billed and insurance amounts
            </button>
          )}
          <div className="space-y-2">
            <p className={labelClass}>Paid from</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Paid from">
              {PAID_FROM.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  role="radio"
                  aria-checked={d.paidFrom === p.value}
                  onClick={() => setD({ ...d, paidFrom: p.value })}
                  className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors ${d.paidFrom === p.value ? "gradient-primary border-transparent text-white" : "bg-card text-foreground hover:border-primary/50"}`}
                  data-testid={`button-paid-${p.value}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          {d.paidFrom === "pocket" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2 min-w-0">
                <Label htmlFor="exp-reimb" className={labelClass}>Get paid back from</Label>
                <select
                  id="exp-reimb"
                  className={selectClass}
                  value={d.reimburseFrom}
                  onChange={(e) => setD({ ...d, reimburseFrom: e.target.value })}
                  data-testid="select-expense-reimburse-from"
                >
                  <option value="">Not claiming</option>
                  <option value="hsa">HSA</option>
                  <option value="fsa">FSA</option>
                  <option value="hra">HRA</option>
                </select>
              </div>
              {d.reimburseFrom && (
                <div className="space-y-2 min-w-0">
                  <Label htmlFor="exp-reimb-status" className={labelClass}>Claim status</Label>
                  <select
                    id="exp-reimb-status"
                    className={selectClass}
                    value={d.reimburseStatus}
                    onChange={(e) => setD({ ...d, reimburseStatus: e.target.value })}
                    data-testid="select-expense-reimburse-status"
                  >
                    {REIMBURSE_STATUS.filter((r) => r.value !== "none").map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                </div>
              )}
            </div>
          )}
        </Section>

        <Section title="Counts toward" description="Copays often count toward the out-of-pocket max but not the deductible. Check your plan if you're not sure.">
          <label className="flex items-center justify-between gap-3 min-h-11">
            <span className="text-base font-semibold">Deductible</span>
            <Switch
              checked={d.towardDeductible}
              onCheckedChange={(v) => setD({ ...d, towardDeductible: v, countsTouched: true })}
              data-testid="switch-toward-deductible"
            />
          </label>
          <label className="flex items-center justify-between gap-3 min-h-11">
            <span className="text-base font-semibold">Out-of-pocket max</span>
            <Switch
              checked={d.towardOopMax}
              onCheckedChange={(v) => setD({ ...d, towardOopMax: v, countsTouched: true })}
              data-testid="switch-toward-oop"
            />
          </label>
        </Section>

        <Section title="Receipt and notes" description="Keep the receipt or statement for HSA, FSA and tax records.">
          <input ref={fileRef} type="file" accept={IMAGE_UPLOAD_ACCEPT} className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          {d.receipt ? (
            <div className="flex items-start gap-3">
              <a href={d.receipt} target="_blank" rel="noreferrer" className="shrink-0">
                <img src={d.receipt} alt="Receipt" className="h-24 w-24 rounded-lg border object-cover" />
              </a>
              <div className="flex flex-col gap-2">
                <Button type="button" variant="outline" size="sm" className="h-10" onClick={() => fileRef.current?.click()}>Replace</Button>
                <Button type="button" variant="ghost" size="sm" className="h-10 text-destructive" onClick={() => setD({ ...d, receipt: null })}>Remove</Button>
              </div>
            </div>
          ) : (
            <Button type="button" variant="outline" className="h-12 gap-2" disabled={uploading} onClick={() => fileRef.current?.click()} data-testid="button-add-receipt">
              <Camera className="h-4 w-4" /> {uploading ? "Adding…" : "Add receipt photo"}
            </Button>
          )}
          {uploadError && <p className="text-sm text-destructive">{uploadError}</p>}
          <p className="flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2.5 text-sm text-muted-foreground" data-testid="text-receipt-reminder">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>MedRecords keeps a smaller copy. Before deleting the original from Photos, save it to a second place, like iCloud Drive or email, so you keep a full-size copy.</span>
          </p>
          <div className="space-y-2">
            <Label htmlFor="exp-notes" className={labelClass}>Notes</Label>
            <Textarea
              id="exp-notes"
              className="text-base min-h-[90px]"
              value={d.notes}
              onChange={(e) => setD({ ...d, notes: e.target.value })}
              placeholder="Claim number, check number, what it covered…"
              data-testid="input-expense-notes"
            />
          </div>
        </Section>

        {onDelete && (
          <div className="pb-2">
            {confirmDelete ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3">
                <p className="text-sm flex-1 min-w-[12rem]">Delete this expense? This can't be undone.</p>
                <Button variant="outline" size="sm" className="h-10" onClick={() => setConfirmDelete(false)}>Keep</Button>
                <Button variant="destructive" size="sm" className="h-10" onClick={onDelete} data-testid="button-confirm-delete-expense">Delete</Button>
              </div>
            ) : (
              <Button variant="ghost" className="h-11 gap-2 text-destructive" onClick={() => setConfirmDelete(true)} data-testid="button-delete-expense">
                <Trash2 className="h-4 w-4" /> Delete expense
              </Button>
            )}
          </div>
        )}
      </div>
      <Footer>
        <Button variant="outline" onClick={onCancel} className="h-12 text-base w-full sm:w-auto sm:min-w-[140px]">Cancel</Button>
        <Button
          onClick={submit}
          disabled={!canSave || saving}
          className="gradient-primary text-white border-none h-12 text-base font-semibold w-full sm:w-auto sm:min-w-[200px]"
          data-testid="button-save-expense"
        >
          Save Expense
        </Button>
      </Footer>
    </div>
  );
}

// ==================== Plan & accounts form ====================

function PlanForm({ year, initial, previous, patients, onSubmit, onCancel, saving }: {
  year: number;
  initial: SpendingPlan | null;
  previous: SpendingPlan | null;
  patients: Patient[];
  onSubmit: (plan: SpendingPlan) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const toDraft = (p: SpendingPlan | null) => ({
    hsaCoverage: p?.hsaCoverage ?? "",
    hsaCatchUp: p?.hsaCatchUp ?? false,
    hsaStartBalance: moneyInput(p?.hsaStartBalance),
    hsaContributed: moneyInput(p?.hsaContributed),
    fsaElection: moneyInput(p?.fsaElection),
    fsaCarryover: moneyInput(p?.fsaCarryover),
    fsaDeadline: p?.fsaDeadline ?? "",
    hraAmount: moneyInput(p?.hraAmount),
    familyDeductible: moneyInput(p?.familyDeductible),
    familyOopMax: moneyInput(p?.familyOopMax),
    people: Object.fromEntries(
      patients.map((pt) => [String(pt.id), {
        deductible: moneyInput(p?.people?.[String(pt.id)]?.deductible),
        oopMax: moneyInput(p?.people?.[String(pt.id)]?.oopMax),
      }]),
    ) as Record<string, { deductible: string; oopMax: string }>,
  });
  const [d, setD] = useState(() => toDraft(initial));
  const limits = IRS_LIMITS[year];
  const hsaLimit = d.hsaCoverage && limits
    ? (d.hsaCoverage === "family" ? limits.hsaFamily : limits.hsaSelf) + (d.hsaCatchUp ? limits.hsaCatchUp : 0)
    : null;

  const copyPrevious = () => {
    if (!previous) return;
    // Limits usually carry over; balances and contributions start fresh.
    const next = toDraft({ ...previous, year, hsaContributed: null, hsaStartBalance: null, fsaCarryover: null, fsaDeadline: null });
    setD(next);
  };

  const setPerson = (id: string, field: "deductible" | "oopMax", v: string) =>
    setD((cur) => ({ ...cur, people: { ...cur.people, [id]: { ...cur.people[id], [field]: v } } }));

  const submit = () => {
    const people: SpendingPlan["people"] = {};
    for (const [id, v] of Object.entries(d.people)) {
      const deductible = parseMoney(v.deductible);
      const oopMax = parseMoney(v.oopMax);
      if (deductible !== null || oopMax !== null) people[id] = { deductible, oopMax };
    }
    onSubmit({
      year,
      hsaCoverage: (d.hsaCoverage || null) as SpendingPlan["hsaCoverage"],
      hsaCatchUp: d.hsaCatchUp,
      hsaStartBalance: parseMoney(d.hsaStartBalance),
      hsaContributed: parseMoney(d.hsaContributed),
      fsaElection: parseMoney(d.fsaElection),
      fsaCarryover: parseMoney(d.fsaCarryover),
      fsaDeadline: d.fsaDeadline || null,
      hraAmount: parseMoney(d.hraAmount),
      familyDeductible: parseMoney(d.familyDeductible),
      familyOopMax: parseMoney(d.familyOopMax),
      people,
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 py-5 space-y-5 bg-muted/20">
        {!initial && previous && (
          <Button variant="outline" className="h-11 gap-2 w-full sm:w-auto" onClick={copyPrevious} data-testid="button-copy-last-year">
            <Copy className="h-4 w-4" /> Start from {previous.year}'s amounts
          </Button>
        )}
        <Section title="Deductible and out-of-pocket max" description="From your insurance plan summary. Leave blank anything that doesn't apply.">
          {patients.map((p) => (
            <div key={p.id} className="space-y-3">
              {patients.length > 1 && (
                <p className="flex items-center gap-2 font-heading font-semibold"><PersonAvatar patient={p} size="xs" /> {p.name}</p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <MoneyField id={`plan-ded-${p.id}`} label="Deductible" value={d.people[String(p.id)]?.deductible ?? ""} onChange={(v) => setPerson(String(p.id), "deductible", v)} placeholder="1,500" testId={`input-plan-deductible-${p.id}`} />
                <MoneyField id={`plan-oop-${p.id}`} label="Out-of-pocket max" value={d.people[String(p.id)]?.oopMax ?? ""} onChange={(v) => setPerson(String(p.id), "oopMax", v)} placeholder="5,000" testId={`input-plan-oop-${p.id}`} />
              </div>
            </div>
          ))}
          {patients.length > 1 && (
            <div className="space-y-3 border-t pt-4">
              <p className="font-heading font-semibold">Family (everyone together)</p>
              <div className="grid grid-cols-2 gap-3">
                <MoneyField id="plan-fam-ded" label="Family deductible" value={d.familyDeductible} onChange={(v) => setD({ ...d, familyDeductible: v })} placeholder="3,000" testId="input-plan-family-deductible" />
                <MoneyField id="plan-fam-oop" label="Family out-of-pocket max" value={d.familyOopMax} onChange={(v) => setD({ ...d, familyOopMax: v })} placeholder="10,000" testId="input-plan-family-oop" />
              </div>
            </div>
          )}
        </Section>

        <Section title="HSA" description="Health savings account.">
          <div className="space-y-2">
            <Label htmlFor="plan-hsa-cov" className={labelClass}>HSA coverage</Label>
            <select id="plan-hsa-cov" className={selectClass} value={d.hsaCoverage} onChange={(e) => setD({ ...d, hsaCoverage: e.target.value })} data-testid="select-plan-hsa-coverage">
              <option value="">No HSA</option>
              <option value="self">Self-only</option>
              <option value="family">Family</option>
            </select>
          </div>
          {d.hsaCoverage && (
            <>
              <label className="flex items-center justify-between gap-3 min-h-11">
                <span className="text-base font-semibold">55 or older (catch-up)</span>
                <Switch checked={d.hsaCatchUp} onCheckedChange={(v) => setD({ ...d, hsaCatchUp: v })} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <MoneyField id="plan-hsa-start" label="Balance on Jan 1" value={d.hsaStartBalance} onChange={(v) => setD({ ...d, hsaStartBalance: v })} testId="input-plan-hsa-start" />
                <MoneyField id="plan-hsa-contrib" label={`Put in for ${year}`} value={d.hsaContributed} onChange={(v) => setD({ ...d, hsaContributed: v })} testId="input-plan-hsa-contributed" />
              </div>
              <p className="text-xs text-muted-foreground">
                Include your employer's deposits.{hsaLimit !== null ? ` The IRS limit for ${year} is ${moneyShort(hsaLimit)}.` : ""}
              </p>
            </>
          )}
        </Section>

        <Section title="FSA" description="Health flexible spending account. Leave blank if you don't have one.">
          <div className="grid grid-cols-2 gap-3">
            <MoneyField id="plan-fsa" label={`Elected for ${year}`} value={d.fsaElection} onChange={(v) => setD({ ...d, fsaElection: v })} testId="input-plan-fsa-election" hint={limits ? `IRS limit ${moneyShort(limits.fsa)}` : undefined} />
            <MoneyField id="plan-fsa-carry" label="Carried over" value={d.fsaCarryover} onChange={(v) => setD({ ...d, fsaCarryover: v })} testId="input-plan-fsa-carryover" />
          </div>
          <div className="space-y-2 min-w-0">
            <Label htmlFor="plan-fsa-deadline" className={labelClass}>Last day to use it</Label>
            <Input id="plan-fsa-deadline" type="date" className={`${controlClass} appearance-none min-w-0 max-w-full`} value={d.fsaDeadline} onChange={(e) => setD({ ...d, fsaDeadline: e.target.value })} data-testid="input-plan-fsa-deadline" />
            <p className="text-xs text-muted-foreground">Often December 31, or a grace date in March. Check with your employer.</p>
          </div>
        </Section>

        <Section title="HRA" description="Health reimbursement arrangement from an employer. Leave blank if you don't have one.">
          <MoneyField id="plan-hra" label={`Available for ${year}`} value={d.hraAmount} onChange={(v) => setD({ ...d, hraAmount: v })} testId="input-plan-hra" />
        </Section>
      </div>
      <Footer>
        <Button variant="outline" onClick={onCancel} className="h-12 text-base w-full sm:w-auto sm:min-w-[140px]">Cancel</Button>
        <Button onClick={submit} disabled={saving} className="gradient-primary text-white border-none h-12 text-base font-semibold w-full sm:w-auto sm:min-w-[200px]" data-testid="button-save-plan">
          Save {year} Plan
        </Button>
      </Footer>
    </div>
  );
}

// ==================== Summary pieces ====================

function Bar({ p, testId }: { p: Progress; testId?: string }) {
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" data-testid={testId}>
      <div
        className={`h-full rounded-full ${p.done ? "bg-emerald-500" : "gradient-primary"}`}
        style={{ width: `${Math.max(p.ratio * 100, p.counted > 0 ? 3 : 0)}%` }}
      />
    </div>
  );
}

function ProgressRow({ label, p, testId }: { label: string; p: Progress; testId?: string }) {
  if (p.limit === null) return null;
  return (
    <div className="space-y-1.5" data-testid={testId}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">{label}</p>
        <p className="text-sm tabular-nums text-muted-foreground">
          <span className="font-semibold text-foreground">{moneyShort(p.met)}</span> of {moneyShort(p.limit)}
        </p>
      </div>
      <Bar p={p} />
      <p className={`text-xs ${p.done ? "text-emerald-700 dark:text-emerald-400 font-semibold" : "text-muted-foreground"}`}>
        {p.done ? "Met for the year" : `${moneyShort(p.left)} to go`}
      </p>
    </div>
  );
}

function AccountRow({ a, plan, year }: { a: YearSummary["accounts"][number]; plan: SpendingPlan | null; year: number }) {
  const label = ACCOUNT_LABEL[a.key];
  const used = a.spentDirect + a.reimbursed + a.pending;
  const deadlineDays = a.key === "fsa" && plan?.fsaDeadline ? daysUntil(plan.fsaDeadline) : null;
  const hsaLimit = a.key === "hsa" ? hsaLimitFor(plan) : null;
  const contributed = plan?.hsaContributed ?? 0;
  const ratio = a.funded ? Math.min(1, used / a.funded) : 0;
  return (
    <div className="space-y-1.5" data-testid={`account-${a.key}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">{label}</p>
        {a.left !== null ? (
          <p className="text-sm tabular-nums text-muted-foreground">
            <span className={`font-semibold ${a.left < 0 ? "text-destructive" : "text-foreground"}`}>{money(a.left)}</span> left
          </p>
        ) : (
          <p className="text-sm tabular-nums text-muted-foreground">{money(used)} used</p>
        )}
      </div>
      {a.funded !== null && (
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full gradient-primary" style={{ width: `${ratio * 100}%` }} />
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {[
          a.spentDirect ? `${money(a.spentDirect)} paid from ${label}` : null,
          a.reimbursed ? `${money(a.reimbursed)} paid back` : null,
          a.pending ? `${money(a.pending)} claimed, not paid back yet` : null,
          a.funded !== null ? `${money(a.funded)} for ${year}` : null,
        ].filter(Boolean).join(" · ") || "Nothing used yet"}
      </p>
      {a.key === "fsa" && deadlineDays !== null && a.left !== null && a.left > 0 && deadlineDays >= 0 && deadlineDays <= 90 && (
        <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400" data-testid="fsa-deadline-warning">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          Use {money(a.left)} by {format(parseISO(plan!.fsaDeadline!), "MMM d")}, {deadlineDays === 0 ? "today" : `${deadlineDays} day${deadlineDays === 1 ? "" : "s"} left`}
        </p>
      )}
      {a.key === "hsa" && hsaLimit !== null && (
        <p className="text-xs text-muted-foreground" data-testid="hsa-contribution-room">
          Put in {moneyShort(contributed)} of the {moneyShort(hsaLimit)} IRS limit
          {contributed < hsaLimit ? ` · ${moneyShort(hsaLimit - contributed)} room left for ${year}` : " · limit reached"}
        </p>
      )}
    </div>
  );
}

function Collapsible({ title, right, children, testId, defaultOpen = false }: {
  title: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; testId?: string; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card data-testid={testId}>
      <button type="button" className="flex w-full min-h-12 items-center gap-2 px-4 py-3 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="flex-1 font-heading text-base font-semibold">{title}</span>
        {right}
        <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <CardContent className="px-4 pb-4 pt-0">{children}</CardContent>}
    </Card>
  );
}

// ==================== Print ====================

function printSummary(opts: {
  year: number; scopeLabel: string; s: YearSummary; all: YearSummary; expenses: MedicalExpense[];
  patients: Patient[]; plan: SpendingPlan | null; personId: number | null;
}) {
  const { year, scopeLabel, s, all, expenses, patients, plan, personId } = opts;
  const w = window.open("", "_blank", "width=800,height=600");
  if (!w) return;
  const name = (id: number) => patients.find((p) => p.id === id)?.name ?? "";
  const progressLine = (label: string, p: Progress) =>
    p.limit === null ? "" : `<tr><td>${escapeHtml(label)}</td><td>${money(p.met)} of ${money(p.limit)}</td><td>${p.done ? "Met" : money(p.left) + " to go"}</td></tr>`;
  const personRows = (personId === null ? all.people : all.people.filter((p) => p.patientId === personId))
    .map((p) => progressLine(`${name(p.patientId)} deductible`, p.deductible) + progressLine(`${name(p.patientId)} out-of-pocket max`, p.oopMax))
    .join("");
  const familyRows = progressLine("Family deductible", all.familyDeductible) + progressLine("Family out-of-pocket max", all.familyOopMax);
  const accountRows = all.accounts
    .filter((a) => a.funded !== null || a.spentDirect || a.reimbursed || a.pending)
    .map((a) => `<tr><td>${ACCOUNT_LABEL[a.key]}</td><td>${a.funded !== null ? money(a.funded) : "—"}</td><td>${money(a.spentDirect)}</td><td>${money(a.reimbursed)}</td><td>${money(a.pending)}</td><td>${a.left !== null ? money(a.left) : "—"}</td></tr>`)
    .join("");
  const catRows = s.byCategory.map((c) => `<tr><td>${escapeHtml(c.label)}</td><td>${c.count}</td><td>${money(c.total)}</td></tr>`).join("");
  const expRows = [...expenses].sort((a, b) => a.date.localeCompare(b.date)).map((e) => `<tr>
    <td>${escapeHtml(format(parseISO(e.date), "MMM d, yyyy"))}</td>
    ${personId === null ? `<td>${escapeHtml(name(e.patientId))}</td>` : ""}
    <td>${escapeHtml(e.description)}</td>
    <td>${escapeHtml(categoryLabel(e.category))}</td>
    <td>${escapeHtml(paidFromLabel(e.paidFrom))}${e.paidFrom === "pocket" && e.reimburseFrom ? ` (${ACCOUNT_LABEL[e.reimburseFrom]}: ${escapeHtml(reimburseLabel(e.reimburseStatus))})` : ""}</td>
    <td class="num">${money(e.amount)}</td></tr>`).join("");
  w.document.write(`<!DOCTYPE html><html><head><title>Medical Spending ${year}</title><style>
    body { font-family: 'Karla', Arial, sans-serif; padding: 24px; color: #1e293b; }
    h1 { font-family: 'Montserrat', Arial, sans-serif; font-size: 20px; margin: 0 0 4px; }
    h2 { font-family: 'Montserrat', Arial, sans-serif; font-size: 15px; margin: 20px 0 6px; }
    .sub { color: #64748b; font-size: 13px; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { text-align: left; padding: 5px 6px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    th { color: #475569; font-weight: 600; }
    .num { text-align: right; white-space: nowrap; }
    .total { font-size: 16px; font-weight: 700; }
  </style></head><body>
  <h1>Medical Spending ${year}</h1>
  <div class="sub">${escapeHtml(scopeLabel)} · Printed ${escapeHtml(format(new Date(), "MMM d, yyyy"))}</div>
  <div class="total">Total: ${money(s.total)} across ${s.count} expense${s.count === 1 ? "" : "s"}</div>
  <div class="sub">Own money ${money(s.byPaidFrom.pocket)} · HSA ${money(s.byPaidFrom.hsa)} · FSA ${money(s.byPaidFrom.fsa)} · HRA ${money(s.byPaidFrom.hra)} · Not paid yet ${money(s.byPaidFrom.unpaid)}${s.insurancePaid ? ` · Insurance paid ${money(s.insurancePaid)}` : ""}</div>
  ${personRows || familyRows ? `<h2>Deductible and out-of-pocket max</h2><table>${personRows}${familyRows}</table>` : ""}
  ${accountRows ? `<h2>Accounts (whole household)</h2><table><tr><th>Account</th><th>For ${year}</th><th>Paid from it</th><th>Paid back</th><th>Waiting</th><th>Left</th></tr>${accountRows}</table>` : ""}
  ${catRows ? `<h2>By category</h2><table><tr><th>Category</th><th>Count</th><th class="num">Total</th></tr>${catRows}</table>` : ""}
  <h2>Expenses</h2>
  <table><tr><th>Date</th>${personId === null ? "<th>Person</th>" : ""}<th>Description</th><th>Category</th><th>Paid from</th><th class="num">Your share</th></tr>${expRows}</table>
  ${plan?.fsaDeadline ? `<div class="sub" style="margin-top:12px">FSA last day to use: ${escapeHtml(format(parseISO(plan.fsaDeadline), "MMM d, yyyy"))}</div>` : ""}
  </body></html>`);
  w.document.close();
  w.focus();
  const triggerPrint = () => w.print();
  w.onafterprint = () => w.close();
  if (w.document.readyState === "complete") setTimeout(triggerPrint, 100);
  else w.onload = () => setTimeout(triggerPrint, 100);
}

// ==================== Page ====================

export default function Spending() {
  const max = useMax();
  const { patients, activePatient, activePatientId } = usePatient();
  const { toast } = useToast();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [scope, setScope] = useState<"person" | "everyone">("person");
  const [editing, setEditing] = useState<MedicalExpense | "new" | null>(null);
  const [planOpen, setPlanOpen] = useState(false);

  // A one-person household has nothing to switch between.
  useEffect(() => {
    if (patients.length <= 1 && scope !== "person") setScope("person");
  }, [patients.length, scope]);

  const { data: expenses = [], isLoading } = useQuery<MedicalExpense[]>({
    queryKey: ["expenses", year],
    queryFn: () => getExpensesForYear(year),
  });
  const { data: years = [] } = useQuery<number[]>({ queryKey: ["expense-years"], queryFn: getExpenseYears });
  const { data: plan = null } = useQuery<SpendingPlan | null>({ queryKey: ["spending-plan", year], queryFn: () => getSpendingPlan(year) });
  const { data: previousPlan = null } = useQuery<SpendingPlan | null>({ queryKey: ["spending-plan", year - 1], queryFn: () => getSpendingPlan(year - 1) });

  const yearOptions = useMemo(() => {
    const set = new Set<number>([thisYear, thisYear + 1, year, ...years]);
    return Array.from(set).sort((a, b) => b - a);
  }, [years, year, thisYear]);

  const personId = scope === "person" ? activePatientId : null;
  const scoped = useMemo(() => (personId === null ? expenses : expenses.filter((e) => e.patientId === personId)), [expenses, personId]);
  const all = useMemo(() => summarize(year, expenses, plan, patients), [year, expenses, plan, patients]);
  const s = useMemo(() => summarize(year, scoped, plan, patients), [year, scoped, plan, patients]);
  const me = all.people.find((p) => p.patientId === activePatientId);
  const patientById = (id: number) => patients.find((p) => p.id === id);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["expenses"] });
    queryClient.invalidateQueries({ queryKey: ["expense-years"] });
  };
  const saveMut = useMutation({
    mutationFn: async (data: Omit<MedicalExpense, "id" | "createdAt">) => {
      if (editing && editing !== "new" && editing.id !== undefined) return updateExpense(editing.id, data);
      return createExpense({ ...data, createdAt: new Date().toISOString() });
    },
    onSuccess: (saved) => {
      invalidate();
      const wasNew = editing === "new";
      setEditing(null);
      const savedYear = Number(saved.date.slice(0, 4));
      if (savedYear !== year) setYear(savedYear);
      toast({ title: wasNew ? "Expense added" : "Expense updated" });
    },
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteExpense(id),
    onSuccess: () => { invalidate(); setEditing(null); toast({ title: "Expense deleted" }); },
  });
  const planMut = useMutation({
    mutationFn: (p: SpendingPlan) => saveSpendingPlan(p),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["spending-plan"] });
      setPlanOpen(false);
      toast({ title: `${year} plan saved` });
    },
  });

  const scopeLabel = personId === null ? "Everyone" : (activePatient?.name ?? "");
  const hasPlanLimits = Boolean(
    plan && (plan.familyDeductible || plan.familyOopMax || Object.values(plan.people ?? {}).some((p) => p.deductible || p.oopMax)),
  );
  const shownAccounts = all.accounts.filter((a) => a.funded !== null || a.spentDirect || a.reimbursed || a.pending);
  const awaiting = personId === null ? all.awaiting : all.awaiting.filter((e) => e.patientId === personId);
  const awaitingTotal = awaiting.reduce((t, e) => t + e.amount, 0);
  const hasAccount = Boolean(plan?.hsaCoverage || plan?.fsaElection || plan?.hraAmount);

  const months = useMemo(() => {
    const map = new Map<string, MedicalExpense[]>();
    for (const e of scoped) {
      const k = e.date.slice(0, 7);
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [scoped]);

  const exportCsv = async () => {
    const csv = expensesToCsv(scoped, patients);
    const who = personId === null ? "Everyone" : (activePatient?.name ?? "Person").replace(/[^A-Za-z0-9]+/g, "-");
    const res = await saveJsonBackup({ filename: `MedRecords-Spending-${year}-${who}.csv`, json: csv, mimeType: "text/csv", filesOnly: true });
    if (res.kind === "shared" || res.kind === "downloaded") {
      toast({ title: "Spreadsheet ready", description: res.kind === "shared" && isIosLike() ? "Saved where you chose." : "Opens in Excel, Numbers or Google Sheets." });
    } else if (res.kind === "failed") {
      toast({ title: "Couldn't save the spreadsheet", variant: "destructive" });
    }
  };

  const draft = editing === null ? null : draftFrom(editing === "new" ? undefined : editing, activePatientId);

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-3xl w-full min-w-0 overflow-x-hidden">
      <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-primary -ml-1 px-1 py-1.5" data-testid="link-back-to-dashboard">
        <ArrowLeft className="w-4 h-4" /> Back to Dashboard
      </Link>
      <div className="flex items-start justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight">Medical Spending</h1>
          <p className="text-sm sm:text-base text-muted-foreground font-body mt-1.5">Costs, deductibles and HSA or FSA money for the year</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="outline" className="h-11 w-11 shrink-0" aria-label="More spending options" data-testid="button-spending-menu">
              <MoreHorizontal className="h-5 w-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {max && (
              <DropdownMenuItem onSelect={() => setPlanOpen(true)} data-testid="menu-spending-plan">
                <Settings2 className="mr-2 h-4 w-4" /> {year} plan and accounts
              </DropdownMenuItem>
            )}
            <DropdownMenuItem disabled={scoped.length === 0} onSelect={() => printSummary({ year, scopeLabel, s, all, expenses: scoped, patients, plan, personId })} data-testid="menu-spending-print">
              <Printer className="mr-2 h-4 w-4" /> Print {year} summary
            </DropdownMenuItem>
            <DropdownMenuItem disabled={scoped.length === 0} onSelect={exportCsv} data-testid="menu-spending-csv">
              <FileSpreadsheet className="mr-2 h-4 w-4" /> Export spreadsheet
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {!max && (
        <MaxLockCard
          feature="Medical Spending"
          pitch="Track what your family spends on care each year, see how close you are to your deductible and out-of-pocket max, and keep HSA and FSA claims straight."
          hasRecords={expenses.length > 0}
          testId="card-spending-lock"
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 items-center gap-2">
        <select
          aria-label="Year"
          className={`${selectClass.replace("w-full ", "")} !w-[5.75rem] shrink-0 !h-11 font-semibold`}
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          data-testid="select-spending-year"
        >
          {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        {patients.length > 1 && (
          <div className="inline-flex h-11 min-w-0 rounded-full border bg-card p-1" role="tablist" aria-label="Whose spending">
            {([["person", activePatient?.name.split(" ")[0] || "This person"], ["everyone", "Everyone"]] as const).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={scope === k}
                onClick={() => setScope(k)}
                className={`min-w-0 max-w-[9rem] truncate rounded-full px-3 text-sm font-semibold ${scope === k ? "gradient-primary text-white" : "text-muted-foreground"}`}
                data-testid={`tab-spending-${k}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        </div>
        {max && (
          <Button className="w-full sm:w-auto sm:ml-auto h-11 gradient-primary text-white border-none gap-1" onClick={() => setEditing("new")} data-testid="button-add-expense">
            <Plus className="w-4 h-4" /> Add Expense
          </Button>
        )}
      </div>

      {/* Year total */}
      {(max || expenses.length > 0) && (
        <Card className="gradient-primary text-white border-none" data-testid="card-spending-total">
          <CardContent className="p-4 sm:p-5">
            <p className="text-sm font-semibold text-white/85">{personId === null ? "Everyone" : activePatient?.name} · {year}</p>
            <p className="mt-1 font-heading text-3xl font-bold tabular-nums" data-testid="text-spending-total">{money(s.total)}</p>
            <p className="text-sm text-white/85">
              {s.count === 0 ? "No expenses yet" : `Your share across ${s.count} expense${s.count === 1 ? "" : "s"}`}
              {s.insurancePaid > 0 ? ` · insurance paid ${money(s.insurancePaid)}` : ""}
            </p>
            {s.count > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {PAID_FROM.filter((p) => s.byPaidFrom[p.value] > 0).map((p) => (
                  <span key={p.value} className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold tabular-nums">
                    {p.label} {moneyShort(s.byPaidFrom[p.value])}
                  </span>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Setup prompt */}
      {max && !plan && (
        <button
          type="button"
          onClick={() => setPlanOpen(true)}
          className="flex w-full items-center gap-3 rounded-xl border border-dashed border-primary/40 bg-primary/5 px-4 py-3 text-left"
          data-testid="button-setup-plan"
        >
          <Wallet className="h-5 w-5 shrink-0 text-primary" />
          <span className="flex-1 text-sm">
            <span className="font-semibold">Add your {year} deductible and HSA or FSA amounts</span>
            <span className="block text-muted-foreground">See what's met, what's left and what to claim.</span>
          </span>
        </button>
      )}

      {/* Deductible & OOP */}
      {hasPlanLimits && (
        <Card data-testid="card-deductible">
          <CardContent className="p-4 space-y-4">
            <p className="font-heading text-base font-semibold">Deductible and out-of-pocket max</p>
            {personId !== null && me && (
              <>
                <ProgressRow label={patients.length > 1 ? `${activePatient?.name}'s deductible` : "Deductible"} p={me.deductible} testId="progress-person-deductible" />
                <ProgressRow label={patients.length > 1 ? `${activePatient?.name}'s out-of-pocket max` : "Out-of-pocket max"} p={me.oopMax} testId="progress-person-oop" />
              </>
            )}
            {patients.length > 1 && (
              <>
                <ProgressRow label="Family deductible" p={all.familyDeductible} testId="progress-family-deductible" />
                <ProgressRow label="Family out-of-pocket max" p={all.familyOopMax} testId="progress-family-oop" />
              </>
            )}
            {personId === null && all.people.some((p) => p.deductible.limit !== null || p.oopMax.limit !== null) && (
              <div className="space-y-3 border-t pt-3">
                {all.people.filter((p) => p.deductible.limit !== null || p.oopMax.limit !== null).map((p) => {
                  const pt = patientById(p.patientId);
                  if (!pt) return null;
                  return (
                    <div key={p.patientId} className="flex items-center gap-2.5">
                      <PersonAvatar patient={pt} size="xs" />
                      <p className="flex-1 min-w-0 truncate text-sm font-semibold">{pt.name}</p>
                      <p className="text-xs text-muted-foreground tabular-nums text-right">
                        {p.deductible.limit !== null && (p.deductible.done ? "Deductible met" : `${moneyShort(p.deductible.left)} to deductible`)}
                        {p.deductible.limit !== null && p.oopMax.limit !== null && <br />}
                        {p.oopMax.limit !== null && (p.oopMax.done ? "Out-of-pocket max met" : `${moneyShort(p.oopMax.left)} to max`)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Accounts */}
      {shownAccounts.length > 0 && (
        <Card data-testid="card-accounts">
          <CardContent className="p-4 space-y-4">
            <p className="font-heading text-base font-semibold">
              Accounts {patients.length > 1 && <span className="text-sm font-normal text-muted-foreground">· whole household</span>}
            </p>
            {shownAccounts.map((a) => <AccountRow key={a.key} a={a} plan={plan} year={year} />)}
          </CardContent>
        </Card>
      )}

      {/* Waiting to be paid back */}
      {awaiting.length > 0 && (
        <Collapsible
          testId="card-awaiting"
          title={<span className="flex items-center gap-2"><Clock className="h-4 w-4 text-primary" /> To be paid back</span>}
          right={<span className="text-sm font-semibold tabular-nums">{money(awaitingTotal)}</span>}
        >
          <ul className="divide-y">
            {awaiting.map((e) => (
              <li key={e.id}>
                <button type="button" disabled={!max} onClick={() => setEditing(e)} className="flex w-full items-center gap-3 py-2.5 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{e.description}</span>
                    <span className="block text-xs text-muted-foreground">
                      {format(parseISO(e.date), "MMM d")} · {ACCOUNT_LABEL[e.reimburseFrom as AccountKey]} · {reimburseLabel(e.reimburseStatus)}{e.receipt ? "" : " · no receipt"}
                    </span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{money(e.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Collapsible>
      )}

      {/* Own-money costs not being claimed, when an account exists */}
      {hasAccount && s.unclaimedPocket > 0 && (
        <p className="rounded-xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground" data-testid="text-unclaimed">
          <span className="font-semibold text-foreground">{money(s.unclaimedPocket)}</span> paid with your own money isn't being claimed. If it's an eligible cost,
          you may be able to get it back from your HSA or FSA. Open an expense to mark it.
        </p>
      )}

      {/* Category breakdown */}
      {s.byCategory.length > 0 && (
        <Collapsible testId="card-categories" title="By category" right={<span className="text-sm text-muted-foreground">{s.byCategory.length}</span>}>
          <ul className="space-y-2.5">
            {s.byCategory.map((c) => (
              <li key={c.value} className="space-y-1">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-semibold">{c.label} <span className="font-normal text-muted-foreground">· {c.count}</span></span>
                  <span className="tabular-nums">{money(c.total)}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full gradient-primary" style={{ width: `${s.total ? (c.total / s.total) * 100 : 0}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Collapsible>
      )}

      {/* Expense list */}
      {(max || expenses.length > 0) && (
        <div className="space-y-3" data-testid="list-expenses">
          {isLoading ? (
            <div className="h-32 bg-muted animate-pulse rounded-xl" />
          ) : scoped.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center">
                <Receipt className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
                <p className="text-base text-muted-foreground">No expenses for {year} yet</p>
                {max && <p className="mt-1 text-sm text-muted-foreground">Add copays, prescriptions, bills and supplies as they come in.</p>}
              </CardContent>
            </Card>
          ) : (
            months.map(([month, list]) => (
              <div key={month} className="space-y-1.5">
                <div className="flex items-baseline justify-between px-1">
                  <p className="text-sm font-heading font-semibold text-muted-foreground">{format(parseISO(`${month}-01`), "MMMM")}</p>
                  <p className="text-xs tabular-nums text-muted-foreground">{money(list.reduce((t, e) => t + e.amount, 0))}</p>
                </div>
                <Card>
                  <ul className="divide-y">
                    {list.map((e) => {
                      const pt = patientById(e.patientId);
                      const claim = e.paidFrom === "pocket" && e.reimburseFrom && e.reimburseStatus && e.reimburseStatus !== "none";
                      return (
                        <li key={e.id}>
                          <button
                            type="button"
                            disabled={!max}
                            onClick={() => setEditing(e)}
                            className="flex w-full min-h-14 items-center gap-3 px-4 py-2.5 text-left disabled:cursor-default"
                            data-testid={`expense-${e.id}`}
                          >
                            {personId === null && pt && <PersonAvatar patient={pt} size="sm" />}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold">{e.description}</span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {format(parseISO(e.date), "MMM d")} · {categoryLabel(e.category)}
                                {e.paidFrom !== "pocket" ? ` · ${paidFromLabel(e.paidFrom)}` : ""}
                                {claim ? ` · ${e.reimburseStatus === "reimbursed" ? "paid back" : "claim " + (e.reimburseStatus === "submitted" ? "sent" : "to send")}` : ""}
                              </span>
                            </span>
                            {e.receipt && <Receipt className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Receipt saved" />}
                            <span className={`text-sm font-semibold tabular-nums ${e.paidFrom === "unpaid" ? "text-amber-700 dark:text-amber-400" : ""}`}>{money(e.amount)}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              </div>
            ))
          )}
        </div>
      )}

      {scoped.length > 0 && (
        <p className="flex items-start gap-1.5 px-1 text-xs text-muted-foreground">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          These totals come from what you enter. Your insurer's statements are the final word on what counts toward your deductible.
        </p>
      )}

      {/* Expense dialog */}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className={DIALOG_CLASS}>
          <DialogHeader className="gradient-primary text-white px-5 sm:px-6 pt-3 pb-3 sm:pt-4 sm:pb-4 text-left space-y-1 shrink-0">
            <DialogTitle className="font-heading text-2xl font-bold text-white">{editing === "new" ? "New Expense" : "Edit Expense"}</DialogTitle>
            <DialogDescription className="text-white/85 text-sm">A visit, prescription, bill or supply. Only the description, date and your share are required.</DialogDescription>
          </DialogHeader>
          {draft && (
            <ExpenseForm
              key={editing === "new" ? "new" : (editing as MedicalExpense).id}
              initial={draft}
              patients={patients}
              saving={saveMut.isPending}
              onSubmit={(data) => saveMut.mutate(data)}
              onCancel={() => setEditing(null)}
              onDelete={editing !== "new" && editing?.id !== undefined ? () => deleteMut.mutate((editing as MedicalExpense).id!) : undefined}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Plan dialog */}
      <Dialog open={planOpen} onOpenChange={setPlanOpen}>
        <DialogContent className={DIALOG_CLASS}>
          <DialogHeader className="gradient-primary text-white px-5 sm:px-6 pt-3 pb-3 sm:pt-4 sm:pb-4 text-left space-y-1 shrink-0">
            <DialogTitle className="font-heading text-2xl font-bold text-white">{year} Plan and Accounts</DialogTitle>
            <DialogDescription className="text-white/85 text-sm">Fill in only what applies. You can change these any time.</DialogDescription>
          </DialogHeader>
          {planOpen && (
            <PlanForm
              year={year}
              initial={plan}
              previous={previousPlan}
              patients={patients}
              saving={planMut.isPending}
              onSubmit={(p) => planMut.mutate(p)}
              onCancel={() => setPlanOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
