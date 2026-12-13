"use client";

import { useState } from "react";
import Badge from "@/components/Badge";
import Button from "@/components/Button";
import Card from "@/components/Card";
import DataTable, { Totals } from "@/components/DataTable";
import { Field, Input } from "@/components/Field";
import LoadState from "@/components/LoadState";
import Modal from "@/components/Modal";
import PageHeader from "@/components/PageHeader";
import StatCard, { StatGrid } from "@/components/StatCard";
import { useUI } from "@/components/UIProvider";
import { useApi } from "@/hooks/useApi";
import { useSubmit } from "@/hooks/useSubmit";
import { createCreditNote, deleteCreditNote, getAllCreditNotes, updateCreditNote } from "@/services/CreditNoteServices";
import { getAllExpenses } from "@/services/ExpenseServices";
import type { CreditNote, DailyExpense } from "@/types";
import { fmtDate, inr, isoDay, num, sum, today } from "@/utils/Format";
import { esc, printDoc } from "@/utils/Print";

/** First day of the current month, e.g. 2026-12-01. */
const monthStart = () => `${today().slice(0, 8)}01`;

const loadLedger = () => Promise.all([getAllCreditNotes(), getAllExpenses()]);

export default function CreditNoteScreen() {
  const { toast, confirm } = useUI();
  const { busy, run } = useSubmit();
  const q = useApi(loadLedger);
  // Defaults to this month so far; both ledgers are dated by `createdAt`.
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [editing, setEditing] = useState<CreditNote | "new" | null>(null);

  if (!q.data) return <LoadState error={q.error} onRetry={q.reload} />;
  const [funds, expenses] = q.data;

  const rangeErr = from && to && from > to ? "From date must be on or before the To date." : "";
  // An invalid range is ignored rather than showing an empty ledger.
  const start = rangeErr ? "" : from;
  const end = rangeErr ? "" : to;
  const inRange = <T extends { createdAt?: string }>(rows: T[]) =>
    rows.filter((r) => {
      const day = isoDay(r.createdAt);
      return (!start || day >= start) && (!end || day <= end);
    });
  const before = <T extends { createdAt?: string }>(rows: T[]) => (start ? rows.filter((r) => isoDay(r.createdAt) < start) : []);

  // Opening = everything added minus everything spent before the From date.
  const opening = sum(before(funds), (f) => f.amount) - sum(before(expenses), (e) => e.amount);
  const rangeFunds = inRange(funds);
  const rangeExpenses = inRange(expenses);
  const fundsAdded = sum(rangeFunds, (f) => f.amount);
  const totalExpenses = sum(rangeExpenses, (e) => e.amount);
  // Balance covers the selected range only; closing also carries the opening forward.
  const balance = fundsAdded - totalExpenses;
  const closing = opening + balance;

  const period = start || end ? `${start ? fmtDate(start) : "Start"} to ${fmtDate(end || today())}` : "All dates";
  const showsToday = (!start || start <= today()) && (!end || end >= today());
  const thisMonth = () => {
    setFrom(monthStart());
    setTo(today());
  };

  const saved = () => {
    setEditing(null);
    q.reload();
  };

  const remove = (f: CreditNote) =>
    confirm(
      <>
        Delete the fund entry of <b>{inr(f.amount)}</b>? Balances from {fmtDate(f.createdAt)} onwards will be recalculated.
      </>,
      () =>
        run(async () => {
          await deleteCreditNote(f._id);
          toast("Fund entry deleted");
          q.reload();
        }),
    );

  const download = () => {
    type Txn = { at: string; type: string; detail: string; credit: number; debit: number };
    const txns: Txn[] = [
      ...rangeFunds.map((f) => ({ at: f.createdAt, type: "Fund added", detail: f.description || "—", credit: f.amount, debit: 0 })),
      ...rangeExpenses.map((e: DailyExpense) => ({
        at: e.createdAt ?? e.date,
        type: "Expense",
        detail: [e.expenseType, e.description].filter(Boolean).join(" — "),
        credit: 0,
        debit: e.amount,
      })),
    ].sort((a, b) => a.at.localeCompare(b.at));

    let running = opening;
    const rows = txns.map((t) => {
      running += t.credit - t.debit;
      return [fmtDate(t.at), t.type, t.detail, t.credit ? inr(t.credit) : "", t.debit ? inr(t.debit) : "", inr(running)];
    });

    const summary: [string, number][] = [
      ["Opening balance", opening],
      ["Total entry amount", fundsAdded],
      ["Total expenses", totalExpenses],
      ["Balance", balance],
      ["Closing balance", closing],
    ];
    const extra = `<table style="width:auto;min-width:320px"><tbody>${summary
      .map(([k, v]) => `<tr><th>${esc(k)}</th><td style="text-align:right">${esc(inr(v))}</td></tr>`)
      .join("")}</tbody></table><h3 style="margin:22px 0 0;font-size:14px">Transactions</h3>`;

    const ok = printDoc(`Credit note ${period}`, ["Date", "Type", "Details", "Credit", "Debit", "Balance"], rows, extra);
    if (!ok) toast("Couldn't open the print dialog", "error");
  };

  return (
    <>
      <PageHeader
        eyebrow="Finance"
        title="Credit Note"
        subtitle="Petty cash — funds added, expenses and carried-forward balance"
        actions={
          <Button variant="ghost" icon="download" onClick={download}>
            Download PDF
          </Button>
        }
      />
      <Card
        title="Period"
        icon="clock"
        action={
          (from !== monthStart() || to !== today()) && (
            <Button variant="ghost" size="sm" icon="x" onClick={thisMonth}>
              This month
            </Button>
          )
        }
      >
        <div className="grid">
          <Field label="From date">
            <Input type="date" value={from} max={to || today()} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="To date" error={rangeErr}>
            <Input type="date" value={to} min={from || undefined} max={today()} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
      </Card>

      <StatGrid wide>
        <StatCard label="Total entry amount" value={fundsAdded} format={inr} icon="rupee" />
        <StatCard label="Total expenses" value={totalExpenses} format={inr} icon="wallet" />
        <StatCard label="Balance" value={balance} format={inr} icon="bank" />
      </StatGrid>

      <Card
        title="Fund entries"
        icon="rupee"
        action={
          <Button size="sm" icon="plus" onClick={() => setEditing("new")}>
            Add fund
          </Button>
        }
      >
        <DataTable
          head={["Date", "Description", "Amount", ""]}
          empty={`No funds added in ${period}`}
          rowKeys={rangeFunds.map((f) => f._id)}
          rows={rangeFunds.map((f) => [
            fmtDate(f.createdAt),
            f.description || <span key="d" className="muted">—</span>,
            <span key="a" className="amount ok">{inr(f.amount)}</span>,
            <div key="x" className="actions" style={{ marginTop: 0, gap: 6, flexWrap: "nowrap" }}>
              <Button variant="ghost" size="sm" icon="edit" disabled={busy} onClick={() => setEditing(f)}>
                Edit
              </Button>
              <Button variant="ghost" size="sm" icon="trash" disabled={busy} onClick={() => remove(f)}>
                Delete
              </Button>
            </div>,
          ])}
        />
        <Totals items={[["Opening balance", inr(opening)], ["Total entry amount", inr(fundsAdded)], ["Closing balance", inr(closing)]]} />
        {!showsToday && (
          <div style={{ marginTop: 12 }}>
            <Badge tone="neutral" dot={false}>New funds are booked on today&apos;s date</Badge>
          </div>
        )}
      </Card>

      {editing && (
        <FundModal
          entry={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            // A new entry is dated today, so bring today into view.
            if (editing === "new" && !showsToday) thisMonth();
            saved();
          }}
        />
      )}
    </>
  );
}

function FundModal({ entry, onClose, onSaved }: { entry: CreditNote | null; onClose: () => void; onSaved: () => void }) {
  const { toast } = useUI();
  const { busy, run } = useSubmit();
  const [amount, setAmount] = useState(entry ? String(entry.amount) : "");
  const [description, setDescription] = useState(entry?.description ?? "");

  const save = () => {
    const value = num(amount);
    if (value <= 0) return toast("Enter an amount greater than zero", "error");
    run(async () => {
      const input = { amount: value, description: description.trim() };
      if (entry) await updateCreditNote(entry._id, input);
      else await createCreditNote(input);
      toast(entry ? "Fund entry updated" : "Fund added");
      onSaved();
    });
  };

  return (
    <Modal
      title={entry ? "Edit fund entry" : "Add fund"}
      subtitle={entry ? `Added ${fmtDate(entry.createdAt)}` : "Booked on today's date"}
      width={520}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="success" icon="check" onClick={save} loading={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <div className="grid">
        <Field label="Amount (₹)">
          <Input type="number" min={0} step="0.01" value={amount} disabled={busy} autoFocus onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Description">
          <Input value={description} disabled={busy} onChange={(e) => setDescription(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
        </Field>
      </div>
    </Modal>
  );
}
