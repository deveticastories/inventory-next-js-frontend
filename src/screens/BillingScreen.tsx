"use client";

import { useState } from "react";
import Badge from "@/components/Badge";
import Button from "@/components/Button";
import Card from "@/components/Card";
import Combo from "@/components/Combo";
import DataTable, { Totals } from "@/components/DataTable";
import { Field, Input, Value } from "@/components/Field";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { useUI } from "@/components/UIProvider";
import { useApi } from "@/hooks/useApi";
import { useSubmit } from "@/hooks/useSubmit";
import { errorMessage } from "@/services/ApiClient";
import { createBilling, getAllBillings, updateBillingPayment } from "@/services/BillingServices";
import { getAllCustomers } from "@/services/CustomerServices";
import { getUaeMainStock } from "@/services/UaeStoreServices";
import type { Billing, Customer } from "@/types";
import { customerName, INVOICE_STATUS_TONE, invoiceStatus } from "@/utils/Display";
import { aed, BAL_EPS, fmtDate, nextCode, nf, num, sum, today } from "@/utils/Format";
import { qtyError } from "@/utils/Validation";
import { invoicePdf, pcs } from "@/utils/InvoicePdf";

type Line = { stockId: string; style: string; product: string; qty: number; price: number };

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Inline error for the Amount paid field, or "" when valid. */
const amountError = (raw: string, total: number) => {
  const v = raw.trim();
  if (!v) return "Enter the amount paid.";
  if (!/^-?\d*\.?\d+$/.test(v) || /\.\d{3,}$/.test(v)) return "Enter a valid amount, e.g. 1000.00.";
  const n = Number(v);
  if (n < 0) return "Amount cannot be less than 0.";
  if (n === 0) return "Amount must be greater than 0. Uncheck Paid if nothing was received.";
  if (round2(n) > round2(total)) return `Amount cannot exceed the invoice total (${aed(total)}).`;
  return "";
};

/** The invoice in the company's boxed invoice format. */
export const billPdf = (b: Billing, customers: Customer[]) => {
  const c = typeof b.customer === "object" && b.customer ? b.customer : customers.find((x) => x._id === b.customer);
  const refundDue = b.refundDue ?? 0;
  return invoicePdf({
    title: "Invoice",
    buyer: {
      name: c?.name ?? "—",
      lines: c?.address ? [c.address] : [],
      fields: [
        ["Mobile", c?.contactNo || "—"],
        ...(c?.whatsAppNo && c.whatsAppNo !== c.contactNo ? ([["WhatsApp", c.whatsAppNo]] as [string, string][]) : []),
        ...(c?.email ? ([["Email", c.email]] as [string, string][]) : []),
      ],
    },
    refs: [
      ["Invoice No.", b.invoiceNo],
      ["Dated", fmtDate(b.date)],
      ["Mode/Terms of Payment", invoiceStatus(b)],
      ["Despatched from", "UAE_MAIN STORE"],
    ],
    items: b.products.map((l) => ({ description: l.productName, note: `Style: ${l.styleNo}`, qty: l.qty, rate: l.unitPrice, amount: l.amount })),
    before: [["Total quantity", pcs(sum(b.products, (l) => l.qty))]],
    totalLabel: "Invoice Total",
    total: b.invoiceTotal,
    after: [
      ["Paid at billing", nf(b.paidAmount ?? 0)],
      ...(b.receivedAmount ? ([["Received (receipts)", nf(b.receivedAmount)]] as [string, string][]) : []),
      ...(b.returnAmount
        ? ([
            ["Less: returns", nf(b.returnAmount)],
            ["Net amount", nf(b.netAmount)],
          ] as [string, string][])
        : []),
      refundDue > 0 ? ["Refund due", nf(refundDue)] : ["Balance due", nf(b.balanceAmount)],
    ],
    highlight: ["Paid at billing", "Balance due", "Refund due"],
    wordsLabel: "Amount Chargeable (in words)",
    declaration: "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.",
  });
};

export default function BillingScreen() {
  const { toast } = useUI();
  const [open, setOpen] = useState(false);
  const q = useApi(() => Promise.all([getAllBillings(), getAllCustomers()]));

  if (!q.data) return <LoadState error={q.error} onRetry={q.reload} />;
  const [bills, customers] = q.data;
  const download = (b: Billing) => {
    try {
      billPdf(b, customers).save(`Sales_${b.invoiceNo}`);
    } catch {
      toast(`Couldn't create the PDF for ${b.invoiceNo}`, "error");
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="UAE"
        title="Billing"
        subtitle="Create customer invoices from UAE_MAIN STORE"
        actions={
          !open && (
            <Button icon="plus" onClick={() => setOpen(true)}>
              Create
            </Button>
          )
        }
      />
      {open && (
        <BillForm
          bills={bills}
          customers={customers}
          onCancel={() => setOpen(false)}
          onCreated={(b) => {
            setOpen(false);
            q.reload();
            download(b);
          }}
        />
      )}
      <Card title="Invoices" icon="receipt">
        <DataTable
          head={["Invoice no", "Date", "Customer", "Amount", "Returns", "Net", "Paid", "Received", "Balance", "Status", ""]}
          empty="No invoices yet"
          rowKeys={bills.map((b) => b._id)}
          rows={bills.map((b) => [
            <span key="n" className="mono">{b.invoiceNo}</span>,
            fmtDate(b.date),
            <b key="c">{customerName(b.customer)}</b>,
            aed(b.invoiceTotal),
            aed(b.returnAmount),
            aed(b.netAmount),
            aed(b.paidAmount ?? 0),
            aed(b.receivedAmount),
            (b.refundDue ?? 0) > 0.005 ? (
              <span key="bal" className="amount" title="Refund due to the customer">
                −{aed(b.refundDue ?? 0)}
              </span>
            ) : (
              <span
                key="bal"
                className={`amount ${b.balanceAmount > BAL_EPS ? "bad" : "ok"}`}
                title={(b.refundedAmount ?? 0) > 0.005 ? `${aed(b.refundedAmount ?? 0)} refunded to the customer` : undefined}
              >
                {aed(b.balanceAmount)}
              </span>
            ),
            <Badge key="st" tone={INVOICE_STATUS_TONE[invoiceStatus(b)]}>
              {invoiceStatus(b)}
            </Badge>,
            <Button key="p" variant="ghost" size="sm" icon="download" onClick={() => download(b)}>
              PDF
            </Button>,
          ])}
        />
      </Card>
    </>
  );
}

function BillForm({
  bills,
  customers,
  onCancel,
  onCreated,
}: {
  bills: Billing[];
  customers: Customer[];
  onCancel: () => void;
  onCreated: (b: Billing) => void;
}) {
  const { toast } = useUI();
  const { busy, run } = useSubmit();
  const stockQ = useApi(() => getUaeMainStock());
  const [date, setDate] = useState(today);
  const [cust, setCust] = useState("");
  const [sty, setSty] = useState("");
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  /** Stock id of the line being edited. */
  const [editing, setEditing] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);
  const [paidAmt, setPaidAmt] = useState("");

  if (!stockQ.data) return <LoadState error={stockQ.error} onRetry={stockQ.reload} />;
  const stock = stockQ.data.data;

  const total = round2(sum(lines, (l) => l.qty * l.price));
  const payErr = paid ? amountError(paidAmt, total) : "";
  const full = paid && !payErr && round2(num(paidAmt)) === total;

  // Lines other than the one being edited — its own qty must not count against it.
  const others = lines.filter((l) => l.stockId !== editing);
  const u = stock.find((x) => x._id === sty);
  const dupErr = u && others.some((l) => l.stockId === u._id) ? `Style ${u.styleNo} is already added — edit that line instead` : null;
  const avail = u ? u.qty - sum(others.filter((l) => l.stockId === u._id), (l) => l.qty) : null;
  // Inline errors, shown as soon as a value is typed.
  const qtyErr = u ? qtyError(qty, { label: "Qty", max: avail! }) : null;
  const priceErr = (() => {
    const v = price.trim();
    if (!u || !v) return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return "Enter a valid selling price, e.g. 25.00";
    if (round2(n) <= 0) return "Selling price must be greater than 0";
    if (round2(n) < round2(u.costAED)) return `Selling price cannot be below landed cost (${aed(u.costAED)})`;
    return null;
  })();
  const dateErr = date && date > today() ? "Invoice date cannot be in the future" : null;

  const resetLine = () => {
    setEditing(null);
    setSty("");
    setQty("");
    setPrice("");
  };

  const startEdit = (l: Line) => {
    setEditing(l.stockId);
    setSty(l.stockId);
    setQty(String(l.qty));
    setPrice(l.price.toFixed(2));
  };

  const add = () => {
    // Prices are in fils: round first so the unit price shown and the line amount always agree.
    const q = num(qty), p = round2(num(price));
    if (!u) return toast("Select a style", "error");
    if (dupErr) return toast(dupErr, "error");
    if (!qty.trim()) return toast("Enter the qty", "error");
    if (qtyErr) return toast(qtyErr, "error");
    if (!price.trim()) return toast("Enter the selling price", "error");
    if (priceErr) return toast(priceErr, "error");
    const line: Line = { stockId: u._id, style: u.styleNo, product: u.productName, qty: q, price: p };
    if (editing) {
      setLines(lines.map((l) => (l.stockId === editing ? line : l)));
      toast(`Style ${u.styleNo} updated`);
    } else {
      setLines([...lines, line]);
    }
    // Start the next style from a clean form.
    resetLine();
  };

  const generate = () => {
    if (!date) return toast("Pick the invoice date", "error");
    if (dateErr) return toast(dateErr, "error");
    if (!cust) return toast("Select a customer", "error");
    if (!lines.length) return toast("Add at least one item", "error");
    if (payErr) return toast(payErr, "error");
    run(async () => {
      let inv = await createBilling({
        date,
        customer: cust,
        products: lines.map((l) => ({ uaeMainStock: l.stockId, qty: l.qty, unitPrice: l.price })),
      });
      if (paid) {
        // Compare against the server's total so the status matches its balance check.
        const amt = round2(num(paidAmt));
        try {
          inv = await updateBillingPayment(inv._id, {
            paidAmount: amt,
            paidStatus: amt >= round2(inv.balanceAmount) ? "Fully Paid" : "Partial Paid",
          });
        } catch (e) {
          // The invoice exists either way — keep it and tell the cashier the payment didn't record.
          toast(`${inv.invoiceNo} saved as Unpaid — payment not recorded: ${errorMessage(e)}`, "error");
          return onCreated(inv);
        }
      }
      toast(`${inv.invoiceNo} generated`);
      onCreated(inv);
    });
  };

  return (
    <Card title="New invoice" icon="receipt">
      <div className="grid">
        <Field label="Invoice no (auto)">
          <Input readOnly value={nextCode("INV-", bills.map((b) => b.invoiceNo))} />
        </Field>
        <Field label="Date" error={dateErr}>
          <Input type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Customer name">
          <Combo options={customers.map((c) => ({ value: c._id, label: c.name }))} value={cust} onChange={setCust} placeholder="Search customer…" />
        </Field>
      </div>
      <div className="row mt">
        <Field label="Style no" error={dupErr}>
          <Combo
            // A style already on the invoice is edited in place, not added twice.
            options={stock.filter((x) => x.qty > 0 && !others.some((l) => l.stockId === x._id)).map((x) => ({ value: x._id, label: `${x.styleNo} — ${x.productName}` }))}
            value={sty}
            onChange={(v) => {
              setSty(v);
              const s = stock.find((x) => x._id === v);
              setPrice(s ? s.sellingPriceAED.toFixed(2) : "");
            }}
            placeholder="Search style…"
          />
        </Field>
        <Field label="Available qty" style={{ flex: "none", width: 120 }}>
          <Value strong>{avail ?? "—"}</Value>
        </Field>
        <Field label="Qty" style={{ flex: "none", width: 150 }} error={qtyErr}>
          <Input type="number" min={1} max={avail ?? undefined} value={qty} aria-invalid={!!qtyErr} onChange={(e) => setQty(e.target.value)} />
        </Field>
        <Field label="Selling price (AED, editable)" style={{ flex: "none", width: 220 }} hint={u ? `Min ${aed(u.costAED)} (landed cost)` : undefined} error={priceErr}>
          <Input
            type="number"
            step="0.01"
            min={u?.costAED}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            aria-invalid={!!priceErr}
            onBlur={() => price.trim() && num(price) > 0 && setPrice(round2(num(price)).toFixed(2))}
            onKeyDown={(e) => e.key === "Enter" && add()}
          />
        </Field>
        <Button icon={editing ? "check" : "plus"} onClick={add} disabled={!!dupErr || !!qtyErr || !!priceErr}>
          {editing ? "Update" : "Add"}
        </Button>
        {editing && (
          <Button variant="ghost" onClick={resetLine}>
            Cancel edit
          </Button>
        )}
      </div>
      <div className="mt">
        <DataTable
          head={["Style no", "Product", "Qty", "Unit price", "Amount", ""]}
          empty="No items added"
          rowKeys={lines.map((l) => l.stockId)}
          rows={lines.map((l) => [
            <span key="s" className="mono">{l.style}</span>,
            <b key="p">{l.product}</b>,
            l.qty,
            aed(l.price),
            <span key="a" className="amount">{aed(l.qty * l.price)}</span>,
            <div key="r" className="actions" style={{ marginTop: 0, gap: 6, flexWrap: "nowrap" }}>
              <Button variant="ghost" size="sm" icon="edit" onClick={() => startEdit(l)} disabled={editing === l.stockId}>
                {editing === l.stockId ? "Editing…" : "Edit"}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon="trash"
                onClick={() => {
                  if (editing === l.stockId) resetLine();
                  setLines(lines.filter((x) => x.stockId !== l.stockId));
                }}
              >
                Remove
              </Button>
            </div>,
          ])}
        />
      </div>
      <Totals items={[["Total qty", sum(lines, (l) => l.qty)], ["Invoice total", aed(total)]]} />
      <div className="pay-row">
        <label className="pay-check">
          <input
            type="checkbox"
            checked={paid}
            onChange={(e) => {
              setPaid(e.target.checked);
              setPaidAmt(e.target.checked ? total.toFixed(2) : "");
            }}
          />
          Paid
        </label>
        {paid && (
          <>
            <div className="field pay-field">
              <label>Amount paid</label>
              <div className={`pay-input ${payErr ? "pay-input-error" : ""}`}>
                <span>AED</span>
                <Input autoFocus inputMode="decimal" value={paidAmt} onChange={(e) => setPaidAmt(e.target.value)} aria-invalid={!!payErr} />
              </div>
              {payErr && <small className="pay-error">{payErr}</small>}
            </div>
            {!payErr && (
              <div className="pay-status">
                <Badge tone={full ? "ok" : "warn"}>{full ? "Paid" : "Partial payment"}</Badge>
                <span>
                  Balance due: <b>{aed(round2(total - num(paidAmt)))}</b>
                </span>
              </div>
            )}
          </>
        )}
      </div>
      <div className="actions">
        <Button variant="success" icon="print" onClick={generate} disabled={busy || !!payErr || !!dateErr}>
          Generate &amp; download
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Card>
  );
}
