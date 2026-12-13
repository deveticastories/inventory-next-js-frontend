"use client";

import { useState } from "react";
import Button from "@/components/Button";
import Card from "@/components/Card";
import Combo from "@/components/Combo";
import DataTable from "@/components/DataTable";
import { Field, Input, Value } from "@/components/Field";
import ListBlock, { useListFilter } from "@/components/ListBlock";
import LoadState from "@/components/LoadState";
import Modal from "@/components/Modal";
import PageHeader from "@/components/PageHeader";
import { useUI } from "@/components/UIProvider";
import { useApi } from "@/hooks/useApi";
import { useSubmit } from "@/hooks/useSubmit";
import { createPayment, getAllPayments, getPayableInvoices, updatePayment } from "@/services/PaymentServices";
import type { PaymentEntry } from "@/types";
import { vendorName } from "@/utils/Display";
import { BAL_EPS, fmtDate, inr, isoDay, nextCode, num, today } from "@/utils/Format";
import { amountError } from "@/utils/Validation";
import { printDoc } from "@/utils/Print";

type Sort = "all" | "paid" | "out" | "vendor";

const invoiceOf = (x: PaymentEntry) => (typeof x.purchaseInvoice === "object" ? x.purchaseInvoice : null);
const invoiceIdOf = (x: PaymentEntry) => (typeof x.purchaseInvoice === "object" ? x.purchaseInvoice?._id : x.purchaseInvoice);

export default function PaymentEntryScreen() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentEntry | null>(null);
  const filter = useListFilter<Sort>("all");
  const q = useApi(
    () => getAllPayments(filter.s === "paid" ? "paid" : filter.s === "out" ? "outstanding" : "all", filter.s === "vendor" ? "vendor" : "date"),
    [filter.s],
  );
  // every voucher, for the next voucher number
  const all = useApi(() => getAllPayments());

  const reload = () => {
    q.reload();
    all.reload();
  };

  return (
    <>
      <PageHeader
        eyebrow="Finance"
        title="Payment Entry"
        subtitle="Pay vendors against QC-approved purchase invoices"
        actions={
          !open && (
            <Button icon="plus" onClick={() => setOpen(true)}>
              New
            </Button>
          )
        }
      />
      {open && <PaymentForm nextNo={nextCode("PAY-", (all.data ?? []).map((x) => x.paymentVoucherNo))} onSaved={reload} onClose={() => setOpen(false)} />}
      {editing && <EditPaymentModal entry={editing} all={all.data ?? []} onClose={() => setEditing(null)} onSaved={reload} />}
      {!q.data ? (
        <LoadState error={q.error} onRetry={q.reload} />
      ) : (
        <Card title="Payment entries" icon="arrowUp">
          <ListBlock
            title="Payment Entries"
            filter={filter}
            sorts={[
              ["all", "Show: All"],
              ["paid", "Paid purchase invoices"],
              ["out", "Outstanding purchase invoices"],
              ["vendor", "Sort: Vendor name"],
            ]}
            head={["Paid date", "Voucher no", "Purchase invoice no", "Purchase invoice date", "Vendor name", "Payable amount", "Discount", "Paid amount", "Balance amount", "Action"]}
            rowKeys={q.data.map((x) => x._id)}
            rows={q.data.map((x) => {
              const inv = invoiceOf(x);
              return [
                fmtDate(x.paymentDate ?? x.createdAt),
                <span key="v" className="mono">{x.paymentVoucherNo}</span>,
                <span key="i" className="mono">{inv?.invoiceNo ?? "—"}</span>,
                fmtDate(inv?.purchaseDate),
                <b key="n">{vendorName(inv?.vendor)}</b>,
                inr(x.payableAmount),
                inr(x.discount ?? 0),
                <span key="p" className="amount ok">{inr(x.paidAmount)}</span>,
                <span key="b" className="amount">{inr(x.balanceAmount)}</span>,
                <Button key="e" size="sm" variant="ghost" onClick={() => setEditing(x)}>
                  Edit
                </Button>,
              ];
            })}
          />
        </Card>
      )}
    </>
  );
}

type Voucher = { no: string; date: string; inv: string; vendor: string; payable: number; discount: number; paid: number; balance: number };

function PaymentForm({ nextNo, onSaved, onClose }: { nextNo: string; onSaved: () => void; onClose: () => void }) {
  const { toast } = useUI();
  const { busy, run } = useSubmit();
  const q = useApi(getPayableInvoices);
  const [invIds, setInvIds] = useState<string[]>([]);
  const [combo, setCombo] = useState("");
  const [discounts, setDiscounts] = useState<Record<string, string>>({});
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [paidDate, setPaidDate] = useState(today);
  const [last, setLast] = useState<Voucher | null>(null);

  const invoices = q.data ?? [];
  // First selected invoice locks vendor for all subsequent picks.
  const firstInv = invoices.find((x) => x._id === invIds[0]);
  const lockedVendorId = firstInv?.vendor?._id ?? null;
  const selectedInvoices = invIds.map((id) => invoices.find((x) => x._id === id)).filter((x): x is (typeof invoices)[number] => !!x);
  // Available to add: not already selected, same vendor if one is already picked.
  const available = invoices.filter((x) => !invIds.includes(x._id) && (!lockedVendorId || x.vendor?._id === lockedVendorId));

  const addInv = (id: string) => {
    if (!id || invIds.includes(id)) return;
    setInvIds((prev) => [...prev, id]);
    setCombo("");
  };
  const removeInv = (id: string) => {
    setInvIds((prev) => prev.filter((x) => x !== id));
    setDiscounts((prev) => { const { [id]: _d, ...rest } = prev; return rest; });
    setAmounts((prev) => { const { [id]: _a, ...rest } = prev; return rest; });
  };

  const dueOf = (p: (typeof invoices)[number]) => p.balanceAmount;
  const afterDiscountOf = (p: (typeof invoices)[number]) => dueOf(p) - num(discounts[p._id] ?? "");
  const balanceOf = (p: (typeof invoices)[number]) => afterDiscountOf(p) - num(amounts[p._id] ?? "");
  const discountErrOf = (p: (typeof invoices)[number]) =>
    discounts[p._id] !== undefined ? amountError(discounts[p._id]!, { label: "Discount", max: dueOf(p), fmt: inr, allowZero: true }) : null;
  const amountErrOf = (p: (typeof invoices)[number]) =>
    amounts[p._id] !== undefined && !discountErrOf(p) ? amountError(amounts[p._id]!, { label: "Paid amount", max: afterDiscountOf(p), fmt: inr }) : null;

  // Paid date must be on or after the latest invoice date among selected invoices.
  const minInvDate = selectedInvoices.reduce((max, p) => {
    const d = isoDay(p.purchaseDate);
    return d > max ? d : max;
  }, "");
  const dateErr = minInvDate && paidDate && paidDate < minInvDate
    ? `Paid date cannot be before invoice date (${fmtDate(minInvDate)})`
    : null;
  const hasErr = !!(dateErr || selectedInvoices.some((p) => discountErrOf(p) || amountErrOf(p)));
  const totalPaid = selectedInvoices.reduce((s, p) => s + num(amounts[p._id] ?? ""), 0);

  const save = () => {
    if (!selectedInvoices.length) return toast("Select at least one invoice", "error");
    if (!paidDate) return toast("Pick the paid date", "error");
    if (hasErr) return toast(dateErr ?? "Fix the amounts", "error");
    for (const p of selectedInvoices) {
      if (!amounts[p._id]?.trim()) return toast(`Enter paid amount for ${p.invoiceNo}`, "error");
    }
    run(async () => {
      let lastVoucher: Voucher | null = null;
      for (const p of selectedInvoices) {
        const d = num(discounts[p._id] ?? "");
        const a = num(amounts[p._id] ?? "");
        const x = await createPayment({ purchaseInvoice: p._id, discount: d, paidAmount: a, paymentDate: paidDate });
        lastVoucher = { no: x.paymentVoucherNo, date: x.paymentDate ?? paidDate, inv: p.invoiceNo, vendor: vendorName(p.vendor), payable: x.payableAmount, discount: x.discount ?? d, paid: x.paidAmount, balance: x.balanceAmount };
      }
      setLast(lastVoucher);
      setInvIds([]);
      setDiscounts({});
      setAmounts({});
      setCombo("");
      toast(`Payment saved — ${selectedInvoices.length} invoice${selectedInvoices.length > 1 ? "s" : ""}`);
      q.reload();
      onSaved();
    });
  };

  const download = () => {
    if (!last) return toast("Save a voucher first", "error");
    const ok = printDoc(
      `Payment voucher ${last.no}`,
      ["Date", "Invoice", "Vendor", "Payable", "Discount", "Payable after discount", "Paid", "Balance"],
      [[fmtDate(last.date), last.inv, last.vendor, inr(last.payable), inr(last.discount), inr(last.payable - last.discount), inr(last.paid), inr(last.balance)]],
    );
    if (!ok) toast("Couldn't open the print dialog", "error");
  };

  return (
    <Card title="New payment voucher" icon="arrowUp">
      {q.error && <LoadState error={q.error} onRetry={q.reload} />}
      <div className="grid">
        <Field label="Payment voucher no (auto)">
          <Input readOnly value={nextNo} />
        </Field>
        <Field label="Paid date" hint={minInvDate ? `On or after ${fmtDate(minInvDate)}` : undefined} error={dateErr}>
          <Input type="date" min={minInvDate || undefined} max={today()} value={paidDate} onChange={(e) => setPaidDate(e.target.value)} />
        </Field>
      </div>
      <div className="grid mt">
        <Field
          label="Purchase invoice no"
          hint={lockedVendorId ? `Showing invoices for ${vendorName(firstInv?.vendor)} only` : "Select an invoice — subsequent picks are locked to the same vendor"}
        >
          <Combo
            key={combo}
            options={available.map((x) => ({ value: x._id, label: `${x.invoiceNo} — ${vendorName(x.vendor)} (due ${inr(x.balanceAmount)})` }))}
            value={combo}
            onChange={addInv}
            placeholder={q.data ? (available.length ? "Search and add invoice…" : lockedVendorId ? "No more invoices for this vendor" : "No invoices available") : "Loading invoices…"}
          />
        </Field>
        {lockedVendorId && (
          <Field label="Vendor">
            <Value strong>{vendorName(firstInv?.vendor)}</Value>
          </Field>
        )}
      </div>
      {selectedInvoices.length > 0 && (
        <div className="mt">
          <DataTable
            head={["Invoice no", "Invoice date", "Payable", "Discount (₹)", "Paid amount (₹)", "Balance", ""]}
            rowKeys={selectedInvoices.map((p) => p._id)}
            rows={selectedInvoices.map((p) => {
              const dErr = discountErrOf(p);
              const aErr = amountErrOf(p);
              const bal = balanceOf(p);
              return [
                <span key="i" className="mono">{p.invoiceNo}</span>,
                fmtDate(p.purchaseDate),
                inr(dueOf(p)),
                <div key="d">
                  <Input className={`sm${dErr ? " input-error" : ""}`} type="number" min={0} step="0.01" value={discounts[p._id] ?? ""} placeholder="0" onChange={(e) => setDiscounts({ ...discounts, [p._id]: e.target.value })} />
                  {dErr && <small className="field-error">{dErr}</small>}
                </div>,
                <div key="a">
                  <Input className={`sm${aErr ? " input-error" : ""}`} type="number" min={0} step="0.01" value={amounts[p._id] ?? ""} placeholder="0" onChange={(e) => setAmounts({ ...amounts, [p._id]: e.target.value })} />
                  {aErr && <small className="field-error">{aErr}</small>}
                </div>,
                <span key="b" className={`amount ${bal > BAL_EPS || bal < -0.005 ? "bad" : "ok"}`}>{inr(bal)}</span>,
                <Button key="x" variant="ghost" size="sm" icon="x" aria-label="Remove" onClick={() => removeInv(p._id)} />,
              ];
            })}
          />
          {selectedInvoices.length > 1 && (
            <div className="grid mt">
              <Field label="Total paid amount">
                <Value strong>{inr(totalPaid)}</Value>
              </Field>
            </div>
          )}
        </div>
      )}
      <div className="actions">
        <Button variant="success" icon="check" onClick={save} disabled={busy || hasErr || !selectedInvoices.length}>
          OK
        </Button>
        <Button variant="ghost" icon="download" onClick={download}>
          Download voucher
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      </div>
    </Card>
  );
}

function EditPaymentModal({ entry, all, onClose, onSaved }: { entry: PaymentEntry; all: PaymentEntry[]; onClose: () => void; onSaved: () => void }) {
  const { toast } = useUI();
  const { busy, run } = useSubmit();
  const [paidDate, setPaidDate] = useState(isoDay(entry.paymentDate ?? entry.createdAt));
  const [amount, setAmount] = useState(String(entry.paidAmount));
  const inv = invoiceOf(entry);

  // this voucher's amount can grow by whatever is still unpaid on the invoice (latest voucher's balance)
  const vouchers = all.filter((v) => invoiceIdOf(v) === invoiceIdOf(entry));
  const latest = vouchers.reduce<PaymentEntry>((a, v) => ((v.createdAt ?? "") > (a.createdAt ?? "") ? v : a), entry);
  const max = entry.paidAmount + latest.balanceAmount;
  const minDate = isoDay(inv?.purchaseDate);
  const amountErr = amountError(amount, { label: "Paid amount", max, fmt: inr });
  const dateErr = minDate && paidDate && paidDate < minDate ? `Paid date cannot be before the invoice date (${fmtDate(inv?.purchaseDate)})` : null;

  const save = () => {
    const a = num(amount);
    if (!paidDate) return toast("Pick the paid date", "error");
    if (dateErr || amountErr) return toast(dateErr || amountErr!, "error");
    if (!amount.trim()) return toast("Enter the paid amount", "error");
    const input: { paidAmount?: number; paymentDate?: string } = {};
    if (Math.abs(a - entry.paidAmount) > BAL_EPS) input.paidAmount = a;
    if (paidDate !== isoDay(entry.paymentDate ?? entry.createdAt)) input.paymentDate = paidDate;
    if (!Object.keys(input).length) return onClose();
    run(async () => {
      await updatePayment(entry._id, input);
      toast(`Payment updated — ${entry.paymentVoucherNo}`);
      onSaved();
      onClose();
    });
  };

  return (
    <Modal
      title={`Edit payment ${entry.paymentVoucherNo}`}
      subtitle={`${inv?.invoiceNo ?? "—"} · ${vendorName(inv?.vendor)}`}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="success" icon="check" onClick={save} loading={busy} disabled={!!(amountErr || dateErr)}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <div className="grid">
        <Field label="Paid date" hint={minDate ? `On or after ${fmtDate(inv?.purchaseDate)}` : undefined} error={dateErr}>
          <Input type="date" min={minDate || undefined} max={today()} value={paidDate} disabled={busy} onChange={(e) => setPaidDate(e.target.value)} />
        </Field>
        <Field label="Paid amount (₹)" hint={`Up to ${inr(max)}`} error={amountErr}>
          <Input type="number" min={0} step="0.01" value={amount} disabled={busy} aria-invalid={!!amountErr} onChange={(e) => setAmount(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
