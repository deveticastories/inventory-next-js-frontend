"use client";

import { useState } from "react";
import Badge from "@/components/Badge";
import Button from "@/components/Button";
import Card from "@/components/Card";
import Combo from "@/components/Combo";
import DataTable, { Totals } from "@/components/DataTable";
import { Field, Input } from "@/components/Field";
import Icon from "@/components/Icon";
import InfoItem from "@/components/InfoItem";
import LoadState from "@/components/LoadState";
import Notice from "@/components/Notice";
import PageHeader from "@/components/PageHeader";
import StatCard, { StatGrid } from "@/components/StatCard";
import { useUI } from "@/components/UIProvider";
import { useApi } from "@/hooks/useApi";
import { getAllReturnInvoices } from "@/services/UaeStoreServices";
import type { Billing, RefundMode, ReturnInvoice } from "@/types";
import { totalPaid } from "@/utils/Display";
import { aed, fmtDate, isoDay, nf, sum } from "@/utils/Format";
import { invoicePdf, pcs } from "@/utils/InvoicePdf";

const RETURN_STORE = "UAE_RETURN STORE";
const MAIN_STORE = "UAE_MAIN STORE";

/** Returns booked before refund modes existed were settled against the invoice balance. */
const refundModeOf = (r: ReturnInvoice): RefundMode => r.refundMode ?? "Credit Adjustment";

const returnQty = (r: ReturnInvoice) => sum(r.products, (p) => p.returnedQty);
const returnTotal = (r: ReturnInvoice) => sum(r.products, (p) => p.returnValue);
/** Pieces already moved back out of the return store. */
const movedToMain = (r: ReturnInvoice) => sum(r.products, (p) => p.returnedQty - p.inStore);

const customerOf = (r: ReturnInvoice) => r.invoice?.customer ?? null;

/**
 * Invoice settlement after returns, used when the full invoice is at hand:
 * return amount = invoice total − returned value, refundable = received − return amount.
 */
const settlementRows = (r: ReturnInvoice, b: Billing): [string, string][] => {
  const returned = r.invoice?.returnAmount ?? b.returnAmount;
  const returnAmount = b.invoiceTotal - returned;
  const received = totalPaid(b);
  return [
    ["Total invoice value", nf(b.invoiceTotal)],
    ["Returned value", nf(returned)],
    ["Return amount (invoice - returned)", nf(returnAmount)],
    ["Received amount", nf(received)],
    ["Balance amount", nf(b.balanceAmount)],
    ["Refundable amount (received - return amount)", nf(Math.max(0, received - returnAmount))],
  ];
};

/** The return as a credit note in the company's boxed invoice format; `bill` adds the invoice settlement. */
export const returnPdf = (r: ReturnInvoice, bill?: Billing) => {
  const c = customerOf(r);
  return invoicePdf({
    title: "Credit Note",
    docName: "Credit Note",
    buyer: { name: c?.name ?? "—", lines: [], fields: [["Mobile", c?.contactNo || "—"]] },
    refs: [
      ["Credit Note No.", r.returnNo],
      ["Dated", fmtDate(r.returnDate)],
      ["Against Invoice No.", r.invoiceNo],
      ["Invoice Dated", fmtDate(r.invoice?.date)],
      ["Refund Mode", refundModeOf(r)],
      ["Return Type / Reason", `${r.returnType} · ${r.reason}`],
      ["Returned to", r.toStore?.name ?? RETURN_STORE],
    ],
    items: r.products.map((p) => ({ description: p.productName, note: `Style: ${p.styleNo}`, qty: p.returnedQty, rate: p.unitPrice, amount: p.returnValue })),
    before: [["Total quantity", pcs(returnQty(r))]],
    totalLabel: "Credit Note Total",
    total: returnTotal(r),
    after: bill
      ? settlementRows(r, bill)
      : r.invoice
      ? [
          ["Original invoice amount", nf(r.invoice.invoiceTotal)],
          ["Total returns on invoice", nf(r.invoice.returnAmount)],
          ["Remaining net balance", nf(r.invoice.netAmount)],
        ]
      : [],
    highlight: ["Received amount", "Balance amount", "Remaining net balance"],
    wordsLabel: "Amount Refunded / Credited (in words)",
    notes: r.remarks ? [["Remarks", r.remarks]] : [],
    declaration:
      "We confirm that the goods described above were returned by the buyer and the amount shown has been credited / refunded against the invoice.",
  });
};

export default function ReturnInvoiceScreen() {
  const { toast } = useUI();
  const q = useApi(getAllReturnInvoices);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [customer, setCustomer] = useState("");
  const [picked, setPicked] = useState("");

  if (!q.data) return <LoadState error={q.error} onRetry={q.reload} />;
  const returns = q.data; // newest first from the API

  const rangeErr = from && to && from > to ? "From date must be on or before the To date." : "";
  const term = search.trim().toLowerCase();
  const shown = returns.filter((r) => {
    const day = isoDay(r.returnDate);
    return (
      (!term || r.returnNo.toLowerCase().includes(term) || r.invoiceNo.toLowerCase().includes(term)) &&
      (rangeErr || ((!from || day >= from) && (!to || day <= to))) &&
      (!customer || customerOf(r)?._id === customer)
    );
  });

  // A search that narrows to one return opens it straight away; otherwise show the one picked from the list.
  const selected = (term && shown.length === 1 ? shown[0] : shown.find((r) => r._id === picked)) ?? null;
  const filtered = !!(term || from || to || customer);

  const customers = [...new Map(returns.flatMap((r) => (customerOf(r) ? [[customerOf(r)!._id, customerOf(r)!]] : []))).values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({ value: c._id, label: `${c.name}${c.contactNo ? ` — ${c.contactNo}` : ""}` }));

  const download = (r: ReturnInvoice) => {
    try {
      returnPdf(r).save(`Return_${r.returnNo}`);
    } catch {
      toast("Couldn't create the PDF", "error");
    }
  };

  const clear = () => {
    setSearch("");
    setFrom("");
    setTo("");
    setCustomer("");
    setPicked("");
  };

  return (
    <>
      <PageHeader eyebrow="Finance" title="Return Invoice" subtitle="Look up, review and download customer returns and refunds" />

      <StatGrid>
        <StatCard label="Returns" value={shown.length} icon="refresh" hint={filtered ? "Matching the filters" : "All recorded returns"} />
        <StatCard label="Pieces returned" value={sum(shown, returnQty)} icon="box" />
        <StatCard label="Total refunded" value={sum(shown, returnTotal)} format={aed} icon="wallet" />
      </StatGrid>

      <Card
        title="Find a return"
        icon="search"
        action={
          filtered && (
            <Button variant="ghost" size="sm" icon="x" onClick={clear}>
              Clear filters
            </Button>
          )
        }
      >
        <div className="grid">
          <Field label="Return ID or Invoice ID">
            <Input
              autoFocus
              value={search}
              placeholder="Search by Return ID or Invoice ID… e.g. RET-0001 or INV-0002"
              onChange={(e) => {
                setSearch(e.target.value);
                setPicked("");
              }}
            />
          </Field>
          <Field label="From date">
            <Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="To date" error={rangeErr}>
            <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Field label="Customer">
            <Combo options={[{ value: "", label: "All customers" }, ...customers]} value={customer} onChange={setCustomer} placeholder="All customers" />
          </Field>
        </div>
      </Card>

      {selected && <ReturnDetails key={selected._id} r={selected} onDownload={() => download(selected)} />}

      <Card title="Return invoices" icon="file">
        <DataTable
          head={["Return ID", "Return date", "Invoice", "Customer", "Qty", "Refunded", "Refund mode", ""]}
          empty={filtered ? "No matching return invoice found" : "No returns recorded yet"}
          rowKeys={shown.map((r) => r._id)}
          rows={shown.map((r) => [
            <b key="r" className="mono">{r.returnNo}</b>,
            fmtDate(r.returnDate),
            <span key="i" className="mono">{r.invoiceNo}</span>,
            customerOf(r)?.name ?? "—",
            returnQty(r),
            <span key="a" className="amount bad">{aed(returnTotal(r))}</span>,
            refundModeOf(r),
            <div key="x" className="actions" style={{ marginTop: 0, gap: 6, flexWrap: "nowrap" }}>
              <Button variant={selected?._id === r._id ? "primary" : "ghost"} size="sm" icon="eye" onClick={() => setPicked(r._id)}>
                View
              </Button>
              <Button variant="ghost" size="sm" icon="download" onClick={() => download(r)}>
                PDF
              </Button>
            </div>,
          ])}
        />
      </Card>
    </>
  );
}

function ReturnDetails({ r, onDownload }: { r: ReturnInvoice; onDownload: () => void }) {
  const c = customerOf(r);
  const moved = movedToMain(r);
  const total = returnTotal(r);
  return (
    <Card
      className="reveal"
      title={
        <>
          {r.returnNo}{" "}
          <Badge tone={r.reason === "Damage" ? "bad" : "warn"}>
            {r.returnType} · {r.reason}
          </Badge>
        </>
      }
      icon="refresh"
      action={
        <Button icon="download" onClick={onDownload}>
          Download PDF
        </Button>
      }
    >
      <div className="info-grid">
        <InfoItem icon="refresh" label="Return ID · date" value={`${r.returnNo} · ${fmtDate(r.returnDate)}`} />
        <InfoItem icon="receipt" label="Original invoice · date" value={`${r.invoiceNo} · ${fmtDate(r.invoice?.date)}`} />
        <InfoItem icon="contact" label="Customer" value={c?.name ?? "—"} />
        <InfoItem icon="phone" label="Mobile" value={c?.contactNo || "—"} />
        <InfoItem
          icon="warehouse"
          label="Store / location"
          value={`${r.toStore?.name ?? RETURN_STORE}${moved ? ` (${moved} pcs moved to ${MAIN_STORE})` : ""}`}
        />
      </div>

      <div className="mt">
        <DataTable
          head={["Style no", "Product", "Returned qty", "Unit rate", "Line total"]}
          rowKeys={r.products.map((p) => p._id)}
          rows={r.products.map((p) => [
            <span key="s" className="mono">{p.styleNo}</span>,
            <b key="n">{p.productName}</b>,
            `${p.returnedQty} pcs`,
            aed(p.unitPrice),
            <span key="a" className="amount">{aed(p.returnValue)}</span>,
          ])}
        />
      </div>
      <Totals items={[["Total qty", `${returnQty(r)} pcs`], ["Return total", aed(total)]]} />

      <div className="info-grid mt">
        <InfoItem icon="receipt" label="Original invoice amount" value={r.invoice ? aed(r.invoice.invoiceTotal) : "—"} />
        <InfoItem icon="wallet" label="Refunded in this return" value={aed(total)} />
        <InfoItem icon="refresh" label="Total returns on invoice" value={r.invoice ? aed(r.invoice.returnAmount) : "—"} />
        <InfoItem icon="bank" label="Refund mode" value={refundModeOf(r)} />
        <div className="info-item">
          <span className="card-icon">
            <Icon name="check" size={17} />
          </span>
          <div>
            <small>Remaining net invoice balance</small>
            <b className="big" style={{ color: "var(--c-ink)" }}>{r.invoice ? aed(r.invoice.netAmount) : "—"}</b>
          </div>
        </div>
      </div>
      <small className="muted" style={{ display: "block", marginTop: 8 }}>Remaining net = original invoice amount − all returns on the invoice.</small>

      {r.remarks && (
        <div className="mt">
          <Notice>
            <b>Remarks:</b> {r.remarks}
          </Notice>
        </div>
      )}
      {(r.invoice?.refundDue ?? 0) > 0.005 && (
        <div className="mt">
          <Notice tone="warn">
            The customer paid more than the net amount of {r.invoiceNo}. Refund due: <b>{aed(r.invoice!.refundDue!)}</b>
          </Notice>
        </div>
      )}
    </Card>
  );
}
