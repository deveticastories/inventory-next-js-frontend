"use client";

import { useState } from "react";
import Badge from "@/components/Badge";
import Button from "@/components/Button";
import Card from "@/components/Card";
import Combo from "@/components/Combo";
import DataTable from "@/components/DataTable";
import { Field, Input, Select, Value } from "@/components/Field";
import ListBlock, { useListFilter } from "@/components/ListBlock";
import LoadState from "@/components/LoadState";
import Modal from "@/components/Modal";
import Notice from "@/components/Notice";
import PageHeader from "@/components/PageHeader";
import StatCard, { StatGrid } from "@/components/StatCard";
import Tabs from "@/components/Tabs";
import { useUI } from "@/components/UIProvider";
import { useApi } from "@/hooks/useApi";
import { useSubmit } from "@/hooks/useSubmit";
import { getAllBillings } from "@/services/BillingServices";
import {
  createReturn,
  getAllReturnInvoices,
  getReturnable,
  getUaeMainStock,
  getUaeReturnStock,
  moveReturnToMain,
  updateReturn,
} from "@/services/UaeStoreServices";
import { returnPdf } from "@/screens/ReturnInvoiceScreen";
import type { Billing, RefundMode, Returnable, ReturnInvoice, ReturnReason, ReturnType, UaeReturnRow } from "@/types";
import { billingOptions, REFUND_MODES, totalPaid } from "@/utils/Display";
import { aed, BAL_EPS, byDateDesc, fmtDate, hit, isoDay, num, sum, today } from "@/utils/Format";

type Sort = "date" | "style" | "product";
const cmp =
  <T extends { styleNo: string; productName: string }>(s: Sort, date: (x: T) => string) =>
  (a: T, b: T) =>
    s === "style" ? a.styleNo.localeCompare(b.styleNo) : s === "product" ? a.productName.localeCompare(b.productName) : byDateDesc(date(a), date(b));

export default function UaeStoreScreen() {
  const { toast } = useUI();
  const [tab, setTab] = useState<"main" | "ret">("main");
  const [modal, setModal] = useState<"return" | "transfer" | null>(null);
  const [editing, setEditing] = useState<ReturnInvoice | null>(null);
  const [viewing, setViewing] = useState<ReturnInvoice | null>(null);
  const [invoiceView, setInvoiceView] = useState(false);
  const mainF = useListFilter<Sort>("date");
  const retF = useListFilter<Sort>("date");
  const q = useApi(() => Promise.all([getUaeMainStock(), getUaeReturnStock(), getAllReturnInvoices()]));
  // Invoice date, received and balance for the return-store rows come from the invoices themselves.
  const bills = useApi(() => getAllBillings());

  if (!q.data) return <LoadState error={q.error} onRetry={q.reload} />;
  const [main, ret, returns] = q.data;
  // Each return-store row is one style of a return (RET-xxxx); edit and PDF work on that whole return.
  const returnOf = new Map(returns.map((r) => [r._id, r]));
  // Total of every product returned on each invoice (qty × unit price), across all its returns.
  const returnedTotal = new Map<string, number>();
  for (const r of returns) {
    const key = r.invoice?._id;
    if (key) returnedTotal.set(key, (returnedTotal.get(key) ?? 0) + sum(r.products, (p) => p.returnValue));
  }
  const billOf = new Map((bills.data ?? []).map((b) => [b._id, b]));
  // A return can carry several styles (and an older bill the same style on several lines) — the return
  // store shows one row per return (RET-xxxx), with its qty and value added up across every style.
  const retRows = [
    ...ret.data
      .reduce((m, x) => {
        const was = m.get(x.returnId);
        const value = x.returnedQty * x.unitPrice;
        m.set(
          x.returnId,
          was
            ? { ...was, returnedQty: was.returnedQty + x.returnedQty, inStore: was.inStore + x.inStore, returnValue: was.returnValue + value, styles: [...was.styles, x] }
            : { ...x, returnValue: value, styles: [x] },
        );
        return m;
      }, new Map<string, UaeReturnRow & { returnValue: number; styles: UaeReturnRow[] }>())
      .values(),
  ];
  const pending = !bills.data && !bills.error ? "…" : "—";

  const download = (r: ReturnInvoice, bill?: Billing) => {
    try {
      returnPdf(r, bill).save(`Return_${r.returnNo}`);
    } catch {
      toast("Couldn't create the PDF", "error");
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="UAE"
        title="UAE Store Stock"
        subtitle="UAE_MAIN STORE and UAE_RETURN STORE"
        actions={
          tab === "ret" && (
            <>
              <Button icon="plus" onClick={() => setModal("return")}>
                Create return
              </Button>
              <Button variant="ghost" icon="swap" onClick={() => setModal("transfer")}>
                Transfer to UAE main store
              </Button>
            </>
          )
        }
      />
      <Tabs
        tabs={[
          { value: "main", label: "UAE_MAIN STORE" },
          { value: "ret", label: "UAE_RETURN STORE" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "main" ? (
        <div key="main" className="reveal">
          <StatGrid>
            <StatCard label="Stock volume (qty)" value={main.summary.stockVolume ?? 0} icon="layers" />
            <StatCard label="Stock value (at cost)" value={main.summary.stockValue ?? 0} format={aed} icon="warehouse" />
          </StatGrid>
          <Card>
            <ListBlock
              title="UAE_MAIN STORE Stock"
              filter={mainF}
              searchPlaceholder="Search style no / product"
              sorts={[
                ["date", "Sort: Transit date"],
                ["style", "Sort: Style no"],
                ["product", "Sort: Product name"],
              ]}
              head={["Style no", "Product name", "Transit date", "Avl qty", "Unit selling price"]}
              rows={main.data
                .filter((u) => hit(mainF.q, u.styleNo, u.productName))
                .sort(cmp(mainF.s, (u) => u.transitDate))
                .map((u) => [
                  <span key="s" className="mono">{u.styleNo}</span>,
                  <b key="p">{u.productName}</b>,
                  fmtDate(u.transitDate),
                  u.qty,
                  <span key="pr" className="amount ok">{aed(u.sellingPriceAED)}</span>,
                ])}
            />
          </Card>
        </div>
      ) : (
        <div key="ret" className="reveal">
          <StatGrid>
            <StatCard label="Stock volume (qty)" value={ret.summary.stockVolume ?? 0} icon="layers" />
            <StatCard label="Stock value (returned)" value={ret.summary.stockValue ?? 0} format={aed} icon="refresh" />
          </StatGrid>
          <Card>
            <ListBlock
              title="UAE_RETURN STORE"
              filter={retF}
              searchPlaceholder="Search style no / product"
              sorts={[
                ["date", "Sort: Returned date"],
                ["style", "Sort: Style no"],
                ["product", "Sort: Product name"],
              ]}
              empty="No returns yet"
              actions={
                <Button variant="ghost" icon="file" onClick={() => setInvoiceView(true)} disabled={!ret.data.length}>
                  Return Invoice
                </Button>
              }
              head={["Return no", "Invoice no", "Invoice date", "Invoice value", "Received amount", "Balance amount", "Return date", "Return value", "Refund amount", "Refundable amount", "Receivable amount", ""]}
              rows={retRows
                .filter((x) => hit(retF.q, x.invoiceNo, x.returnNo, ...x.styles.flatMap((y) => [y.styleNo, y.productName])))
                .sort(cmp(retF.s, (x) => x.returnDate))
                .map((x) => {
                  const b = billOf.get(x.invoice);
                  const returned = returnedTotal.get(x.invoice) ?? x.invoiceValue - x.updatedInvoiceValue;
                  // Per-row return value = Σ qty returned × unit price over the return's styles (matches Create Return total).
                  const rowReturnValue = x.returnValue;
                  const styleList = x.styles.map((y) => `${y.styleNo} ${y.productName} · ${y.returnedQty} pcs`).join("\n");
                  return [
                    <b key="r" className="mono" title={`${x.reason}\n${styleList}`}>{x.returnNo}</b>,
                    <span key="i" className="mono" title={`${x.returnNo} · ${x.reason}\n${styleList}`}>{x.invoiceNo}</span>,
                    b ? fmtDate(b.date) : pending,
                    aed(x.invoiceValue),
                    b ? aed(totalPaid(b)) : pending,
                    // Balance amount = invoice value − received amount.
                    !b ? (
                      pending
                    ) : (() => {
                      const bal = x.invoiceValue - totalPaid(b);
                      return (
                        <span key="bal" className={`amount ${bal > BAL_EPS ? "bad" : "ok"}`} title={`Invoice value ${aed(x.invoiceValue)} − received ${aed(totalPaid(b))}`}>
                          {aed(bal)}
                        </span>
                      );
                    })(),
                    fmtDate(x.returnDate),
                    <span key="rv" className="amount" title={x.styles.map((y) => `${y.styleNo}: ${y.returnedQty} pcs × ${aed(y.unitPrice)}`).join("\n")}>
                      {aed(rowReturnValue)}
                    </span>,
                    // Refund amount = invoice value − return value.
                    <span key="ra" className="amount" title={`Invoice value ${aed(x.invoiceValue)} − return value ${aed(rowReturnValue)}`}>
                      {aed(x.invoiceValue - rowReturnValue)}
                    </span>,
                    // Refundable amount = refund amount − balance amount (hidden when the row is receivable).
                    !b ? (
                      pending
                    ) : x.invoiceValue - rowReturnValue < x.invoiceValue - totalPaid(b) ? (
                      <span key="rfa" className="muted">—</span>
                    ) : (() => {
                      const bal = x.invoiceValue - totalPaid(b);
                      const refundAmount = x.invoiceValue - rowReturnValue;
                      const refundable = refundAmount - bal;
                      return (
                        <span key="rfa" className={`amount ${refundable > BAL_EPS ? "ok" : ""}`} title={`Refund amount ${aed(refundAmount)} − balance ${aed(bal)}`}>
                          {aed(refundable)}
                        </span>
                      );
                    })(),
                    // Receivable amount = return value − balance amount, only when refund amount < balance amount.
                    !b ? (
                      pending
                    ) : (() => {
                      const received = totalPaid(b);
                      const refundAmount = x.invoiceValue - rowReturnValue;
                      const bal = x.invoiceValue - received;
                      if (!(refundAmount < bal)) return <span key="rca" className="muted">—</span>;
                      const receivable = rowReturnValue - bal;
                      return (
                        <span key="rca" className="amount" title={`Return value ${aed(rowReturnValue)} − balance ${aed(bal)}`}>
                          {aed(Math.abs(receivable))}
                        </span>
                      );
                    })(),
                    <div key="a" className="actions" style={{ marginTop: 0, gap: 6, flexWrap: "nowrap" }}>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon="eye"
                        disabled={!returnOf.has(x.returnId)}
                        title={`View ${x.returnNo}`}
                        aria-label={`View ${x.returnNo}`}
                        onClick={() => setViewing(returnOf.get(x.returnId) ?? null)}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        icon="edit"
                        disabled={!returnOf.has(x.returnId)}
                        title={`Edit ${x.returnNo}`}
                        onClick={() => setEditing(returnOf.get(x.returnId) ?? null)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon="download"
                        disabled={!returnOf.has(x.returnId)}
                        title={`Credit note ${x.returnNo}`}
                        onClick={() => download(returnOf.get(x.returnId)!)}
                      >
                        PDF
                      </Button>
                    </div>,
                  ];
                })}
            />
          </Card>
        </div>
      )}

      {modal === "return" && <ReturnModal returns={returns} onClose={() => setModal(null)} onDone={q.reload} />}
      {modal === "transfer" && <TransferMainModal rows={ret.data} onClose={() => setModal(null)} onDone={q.reload} />}
      {invoiceView && <ReturnInvoiceModal rows={ret.data} returns={returns} bills={billOf} onDownload={download} onClose={() => setInvoiceView(false)} />}
      {viewing && (
        <ReturnDetailsModal
          r={viewing}
          bill={viewing.invoice ? billOf.get(viewing.invoice._id) : undefined}
          onDownload={() => download(viewing, viewing.invoice ? billOf.get(viewing.invoice._id) : undefined)}
          onClose={() => setViewing(null)}
        />
      )}
      {editing && <EditReturnModal key={editing._id} r={editing} onClose={() => setEditing(null)} onDone={q.reload} />}
    </>
  );
}

/** Everything about one return (RET-xxxx): its invoice, settlement and every style returned. */
function ReturnDetailsModal({ r, bill, onDownload, onClose }: { r: ReturnInvoice; bill?: Billing; onDownload: () => void; onClose: () => void }) {
  const inv = r.invoice;
  const total = sum(r.products, (p) => p.returnValue);
  const received = bill ? totalPaid(bill) : undefined;
  return (
    <Modal
      title={`Return ${r.returnNo}`}
      subtitle={`Against invoice ${r.invoiceNo}`}
      onClose={onClose}
      width={900}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button icon="download" onClick={onDownload}>
            Download PDF
          </Button>
        </>
      }
    >
      <div className="grid">
        <Field label="Return no">
          <Value strong><span className="mono">{r.returnNo}</span></Value>
        </Field>
        <Field label="Return date">
          <Value>{fmtDate(r.returnDate)}</Value>
        </Field>
        <Field label="Return type">
          <Value>{r.returnType}</Value>
        </Field>
        <Field label="Reason">
          <Value><Badge tone={r.reason === "Damage" ? "bad" : "warn"}>{r.reason}</Badge></Value>
        </Field>
        <Field label="Refund mode">
          <Value>{r.refundMode ?? "Credit Adjustment"}</Value>
        </Field>
        <Field label="Remarks">
          <Value>{r.remarks || "—"}</Value>
        </Field>
      </div>
      <div className="grid mt">
        <Field label="Invoice no">
          <Value><span className="mono">{r.invoiceNo}</span></Value>
        </Field>
        <Field label="Invoice date">
          <Value>{inv ? fmtDate(inv.date) : "—"}</Value>
        </Field>
        <Field label="Customer">
          <Value>{inv?.customer ? `${inv.customer.name}${inv.customer.contactNo ? ` · ${inv.customer.contactNo}` : ""}` : "—"}</Value>
        </Field>
        <Field label="Invoice value">
          <Value>{inv ? aed(inv.invoiceTotal) : "—"}</Value>
        </Field>
        <Field label="Received amount">
          <Value>{received === undefined ? "—" : aed(received)}</Value>
        </Field>
        <Field label="Balance amount">
          <Value>{inv && received !== undefined ? aed(inv.invoiceTotal - received) : "—"}</Value>
        </Field>
      </div>
      <div className="mt">
        <DataTable
          head={["Style no", "Product", "Returned qty", "Unit price", "Return value", "In return store", "Moved to main"]}
          rowKeys={r.products.map((p) => p._id)}
          rows={r.products.map((p) => [
            <span key="s" className="mono">{p.styleNo}</span>,
            <b key="p">{p.productName}</b>,
            p.returnedQty,
            aed(p.unitPrice),
            <span key="v" className="amount bad">{aed(p.returnValue)}</span>,
            p.inStore,
            movedOf(p),
          ])}
        />
      </div>
      <div className="grid mt">
        <Field label="Total returned qty">
          <Value strong>{sum(r.products, (p) => p.returnedQty)}</Value>
        </Field>
        <Field label="Total return value">
          <Value strong><span className="amount bad">{aed(total)}</span></Value>
        </Field>
      </div>
    </Modal>
  );
}

/** Pick an invoice from the return store and see every return booked against it. */
function ReturnInvoiceModal({
  rows,
  returns,
  bills,
  onDownload,
  onClose,
}: {
  rows: UaeReturnRow[];
  returns: ReturnInvoice[];
  /** Invoices by id, for received / balance in the PDF (may still be loading). */
  bills: Map<string, Billing>;
  onDownload: (r: ReturnInvoice, bill?: Billing) => void;
  onClose: () => void;
}) {
  const [inv, setInv] = useState("");
  const customerOf = (id: string) => returns.find((r) => r.invoice?._id === id)?.invoice?.customer?.name;
  // One option per invoice listed in the UAE_RETURN STORE table.
  const options = [...new Map(rows.map((x) => [x.invoice, x.invoiceNo])).entries()]
    .sort(([, a], [, b]) => b.localeCompare(a))
    .map(([value, no]) => ({ value, label: customerOf(value) ? `${no} — ${customerOf(value)}` : no }));
  const list = returns.filter((r) => r.invoice?._id === inv).sort((a, b) => byDateDesc(a.returnDate, b.returnDate));
  const invoice = list[0]?.invoice;

  return (
    <Modal title="Return Invoice" subtitle="Select an invoice to see its returns" onClose={onClose} width={1240}>
      <Field label="Invoice no">
        <Combo options={options} value={inv} onChange={setInv} placeholder="Select invoice no…" />
      </Field>
      {inv && (
        <div className="mt">
          {invoice && (
            <p className="muted" style={{ marginBottom: 10 }}>
              {invoice.invoiceNo} · {fmtDate(invoice.date)} · {invoice.customer?.name ?? "—"} · Invoice total {aed(invoice.invoiceTotal)} · Returned{" "}
              {aed(invoice.returnAmount)}
            </p>
          )}
          <DataTable
            head={["Return no", "Invoice no", "Return date", "Reason", "Refund mode", "Return products", "Return value", ""]}
            empty="No returns found for this invoice"
            rowKeys={list.map((r) => r._id)}
            rows={list.map((r) => [
              <b key="r" className="mono">{r.returnNo}</b>,
              <span key="i" className="mono">{r.invoiceNo}</span>,
              fmtDate(r.returnDate),
              <Badge key="re" tone={r.reason === "Damage" ? "bad" : "warn"}>{r.reason}</Badge>,
              r.refundMode ?? "Credit Adjustment",
              <div key="p" style={{ display: "grid", gap: 2, minWidth: 220 }}>
                {r.products.map((p) => (
                  <span key={p._id}>
                    <span className="mono">{p.styleNo}</span> · {p.productName} × {p.returnedQty} = {aed(p.returnValue)}
                  </span>
                ))}
              </div>,
              <span key="v" className="amount bad">{aed(sum(r.products, (p) => p.returnValue))}</span>,
              <Button key="d" variant="ghost" size="sm" icon="download" title={`Credit note ${r.returnNo}`} aria-label="Download PDF" onClick={() => onDownload(r, bills.get(inv))} />,
            ])}
          />
        </div>
      )}
    </Modal>
  );
}

function TransferMainModal({ rows, onClose, onDone }: { rows: UaeReturnRow[]; onClose: () => void; onDone: () => void }) {
  const { toast } = useUI();
  const { busy, run } = useSubmit();
  const [id, setId] = useState("");
  const [qty, setQty] = useState("");
  const x = rows.find((z) => z._id === id);

  const submit = () => {
    const q = num(qty);
    if (!x) return toast("Select a style", "error");
    if (q <= 0 || q > x.inStore || !Number.isInteger(q)) return toast(`Qty must be 1 – ${x.inStore}`, "error");
    run(async () => {
      await moveReturnToMain({ returnId: x.returnId, returnProduct: x._id, qty: q });
      toast("Moved to UAE_MAIN STORE");
      onDone();
      onClose();
    });
  };

  return (
    <Modal
      title="Transfer to UAE_MAIN STORE"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="swap" onClick={submit} disabled={busy}>
            Submit
          </Button>
        </>
      }
    >
      <Notice>Damaged returns are not listed.</Notice>
      <div className="grid">
        <Field label="Style no">
          <Combo
            options={rows
              .filter((r) => r.inStore > 0 && r.reason !== "Damage")
              .map((r) => ({ value: r._id, label: `${r.styleNo} — ${r.productName} (qty ${r.inStore})` }))}
            value={id}
            onChange={(v) => {
              setId(v);
              setQty(String(rows.find((z) => z._id === v)?.inStore ?? ""));
            }}
            placeholder="Search style…"
          />
        </Field>
        <Field label="Qty">
          <Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function ReturnModal({ returns, onClose, onDone }: { returns: ReturnInvoice[]; onClose: () => void; onDone: () => void }) {
  const { toast } = useUI();
  const { busy, run } = useSubmit();
  const [inv, setInv] = useState("");
  const [type, setType] = useState<ReturnType>("Fully");
  const [reason, setReason] = useState<ReturnReason>("Damage");
  const [refundMode, setRefundMode] = useState<RefundMode>("Credit Adjustment");
  const [remarks, setRemarks] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [qtys, setQtys] = useState<Record<number, string>>({});
  const full = type === "Fully";

  const bills = useApi(() => getAllBillings());
  const rq = useApi<Returnable | null>(() => (inv ? getReturnable(inv) : Promise.resolve(null)), [inv]);
  const rows = rq.data && rq.data.invoice._id === inv ? rq.data.products : [];
  // An invoice can be returned only once — every style being returned goes on that one return.
  const returnedOn = new Map(returns.filter((r) => r.invoice).map((r) => [r.invoice!._id, r.returnNo]));
  const bill = bills.data?.find((b) => b._id === inv);
  const already = inv ? returnedOn.get(inv) : undefined;

  const submit = () => {
    if (!inv) return toast("Select an invoice", "error");
    if (already) return toast(`This invoice already has a return (${already}) — edit that return instead`, "error");
    const chosen = full ? rows.map((_, i) => i).filter((i) => rows[i]!.returnableQty > 0) : picked;
    const picks: { billingProduct: string; qty: number }[] = [];
    for (const i of chosen) {
      const r = rows[i]!, q = full ? r.returnableQty : num(qtys[i] ?? "");
      if (q > r.returnableQty) return toast("Return qty exceeds returnable qty", "error");
      if (!Number.isInteger(q)) return toast("Return qty must be a whole number", "error");
      if (q > 0) picks.push({ billingProduct: r.billingProduct, qty: q });
    }
    if (!picks.length) return toast("Select products and enter return qty", "error");
    const value = sum(picks, (p) => p.qty * rows.find((r) => r.billingProduct === p.billingProduct)!.unitPrice);
    if (bill && value > bill.invoiceTotal + BAL_EPS)
      return toast(`Return amount ${aed(value)} can't be more than the invoice amount ${aed(bill.invoiceTotal)}`, "error");
    run(async () => {
      await createReturn({
        invoice: inv,
        returnType: type,
        reason,
        refundMode,
        ...(remarks.trim() && { remarks: remarks.trim() }),
        ...(!full && { products: picks }),
      });
      toast("Return recorded");
      onDone();
      onClose();
    });
  };

  return (
    <Modal
      title="Create return"
      subtitle="Record a customer return against an invoice"
      onClose={onClose}
      width={780}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" onClick={submit} disabled={busy || !!already}>
            Submit
          </Button>
        </>
      }
    >
      {bills.error && <LoadState error={bills.error} onRetry={bills.reload} />}
      <div className="grid">
        <Field label="Select invoice">
          <Combo
            options={billingOptions(bills.data ?? []).map((o) => (returnedOn.has(o.value) ? { ...o, label: `${o.label} · returned (${returnedOn.get(o.value)})` } : o))}
            value={inv}
            onChange={(v) => {
              setInv(v);
              setPicked([]);
              setQtys({});
            }}
            placeholder={bills.data ? "Search invoice…" : "Loading invoices…"}
          />
        </Field>
        <Field label="Return type">
          <Select value={type} onChange={(e) => setType(e.target.value as ReturnType)} options={["Fully", "Partial"]} />
        </Field>
        <Field label="Reason">
          <Select value={reason} onChange={(e) => setReason(e.target.value as ReturnReason)} options={["Damage", "Size issue", "Other"]} />
        </Field>
        <Field label="Refund mode" hint="How the returned value is settled">
          <Select value={refundMode} onChange={(e) => setRefundMode(e.target.value as RefundMode)} options={REFUND_MODES} />
        </Field>
        <Field label="Remarks (optional)">
          <Input value={remarks} maxLength={500} placeholder="e.g. Stitching defect" onChange={(e) => setRemarks(e.target.value)} />
        </Field>
      </div>
      {already && <Notice>This invoice already has a return ({already}). Only one return is allowed per invoice — use Edit on that return to change it.</Notice>}
      {inv && rq.error && <LoadState error={rq.error} onRetry={rq.reload} />}
      {!already && rows.length > 0 && (() => {
        const returnQtyOf = (i: number) => {
          const r = rows[i]!;
          if (full) return r.returnableQty;
          if (!picked.includes(i)) return 0;
          return num(qtys[i] ?? "");
        };
        const returnTotal = sum(rows.map((_, i) => returnQtyOf(i) * rows[i]!.unitPrice), (v) => v);
        return (
          <>
            <div className="mt">
              <DataTable
                head={["", "Style no", "Product", "Invoiced", "Returnable", "Return qty"]}
                rowKeys={rows.map((r) => r.billingProduct)}
                rows={rows.map((r, i) => [
                  <input
                    key="c"
                    type="checkbox"
                    disabled={r.returnableQty <= 0 || full}
                    checked={full ? r.returnableQty > 0 : picked.includes(i)}
                    onChange={(e) => setPicked(e.target.checked ? [...picked, i] : picked.filter((x) => x !== i))}
                  />,
                  <span key="s" className="mono">{r.styleNo}</span>,
                  r.productName,
                  r.invoicedQty,
                  r.returnableQty,
                  <Input
                    key="q"
                    className="sm"
                    type="number"
                    min={0}
                    max={r.returnableQty}
                    readOnly={full || r.returnableQty <= 0}
                    value={full ? String(r.returnableQty) : (qtys[i] ?? "")}
                    onChange={(e) => setQtys({ ...qtys, [i]: e.target.value })}
                  />,
                ])}
              />
            </div>
            <div className="grid mt">
              <Field label="Total amount" error={bill && returnTotal > bill.invoiceTotal + BAL_EPS ? `More than the invoice amount ${aed(bill.invoiceTotal)}` : undefined}>
                <Value strong><span className={`amount ${returnTotal > 0 ? "bad" : ""}`}>{aed(returnTotal)}</span></Value>
              </Field>
              {bill && (
                <Field label="Invoice amount">
                  <Value>{aed(bill.invoiceTotal)}</Value>
                </Field>
              )}
            </div>
          </>
        );
      })()}
    </Modal>
  );
}

/** Pieces of a return line already moved back to UAE_MAIN STORE. */
const movedOf = (p: ReturnInvoice["products"][number]) => p.returnedQty - p.inStore;

function EditReturnModal({ r, onClose, onDone }: { r: ReturnInvoice; onClose: () => void; onDone: () => void }) {
  const { toast } = useUI();
  const { busy, run } = useSubmit();
  const [date, setDate] = useState(isoDay(r.returnDate));
  const [reason, setReason] = useState<ReturnReason>(r.reason);
  // Returns booked before refund modes existed were settled against the invoice balance.
  const [refundMode, setRefundMode] = useState<RefundMode>(r.refundMode ?? "Credit Adjustment");
  const [remarks, setRemarks] = useState(r.remarks ?? "");
  const [qtys, setQtys] = useState<Record<string, string>>(() => Object.fromEntries(r.products.map((p) => [p._id, String(p.returnedQty)])));
  const rq = useApi<Returnable | null>(() => (r.invoice ? getReturnable(r.invoice._id) : Promise.resolve(null)), [r.invoice?._id]);

  if (r.invoice && !rq.data)
    return (
      <Modal title={`Edit return ${r.returnNo}`} onClose={onClose}>
        <LoadState error={rq.error} onRetry={rq.reload} />
      </Modal>
    );

  // Still returnable on the invoice per line; this return's own qty can grow by that much.
  const returnable = new Map((rq.data?.products ?? []).map((l) => [l.billingProduct, l.returnableQty]));
  const maxOf = (p: ReturnInvoice["products"][number]) => p.returnedQty + (returnable.get(p.billingProduct) ?? 0);
  const qtyErr = (p: ReturnInvoice["products"][number]) => {
    const raw = (qtys[p._id] ?? "").trim(), q = num(raw);
    if (!raw || !Number.isInteger(q) || q < 1) return "Enter a whole qty of 1 or more";
    if (q < movedOf(p)) return `At least ${movedOf(p)} — already moved to UAE_MAIN STORE`;
    if (q > maxOf(p)) return `At most ${maxOf(p)} — the invoiced qty left to return`;
    return null;
  };
  const minDate = r.invoice ? isoDay(r.invoice.date) : undefined;
  const dateErr = !date
    ? "Pick the return date"
    : minDate && date < minDate
      ? "Return date can't be before the invoice date"
      : date > today()
        ? "Return date can't be in the future"
        : null;
  const anyMoved = r.products.some((p) => movedOf(p) > 0);
  const reasonErr =
    reason === "Damage" && r.reason !== "Damage" && anyMoved ? "Some pieces were already moved to UAE_MAIN STORE, so this return can't be marked Damage" : null;
  const hasErr = !!(dateErr || reasonErr || r.products.some(qtyErr));
  const qtyOf = (p: ReturnInvoice["products"][number]) => (qtyErr(p) ? p.returnedQty : num(qtys[p._id]!));
  const oldTotal = sum(r.products, (p) => p.returnValue);
  const newTotal = sum(r.products, (p) => qtyOf(p) * p.unitPrice);

  const submit = () => {
    if (hasErr) return toast(dateErr ?? reasonErr ?? "Fix the return qty", "error");
    const changedLines = r.products.filter((p) => num(qtys[p._id]!) !== p.returnedQty).map((p) => ({ _id: p._id, qty: num(qtys[p._id]!) }));
    run(async () => {
      await updateReturn(r._id, {
        reason,
        refundMode,
        remarks: remarks.trim(),
        returnDate: date,
        ...(changedLines.length && { products: changedLines }),
      });
      toast(`${r.returnNo} updated`);
      onDone();
      onClose();
    });
  };

  return (
    <Modal
      title={`Edit return ${r.returnNo}`}
      subtitle={`Against invoice ${r.invoiceNo}${r.invoice?.customer ? ` · ${r.invoice.customer.name}` : ""}`}
      onClose={onClose}
      width={780}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" onClick={submit} disabled={busy || hasErr}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="grid">
        <Field label="Return date" error={dateErr}>
          <Input type="date" value={date} min={minDate} max={today()} onChange={(e) => setDate(e.target.value)} aria-invalid={!!dateErr} />
        </Field>
        <Field label="Reason" error={reasonErr}>
          <Select value={reason} onChange={(e) => setReason(e.target.value as ReturnReason)} options={["Damage", "Size issue", "Other"]} />
        </Field>
        <Field label="Refund mode" hint="How the returned value is settled">
          <Select value={refundMode} onChange={(e) => setRefundMode(e.target.value as RefundMode)} options={REFUND_MODES} />
        </Field>
        <Field label="Remarks (optional)">
          <Input value={remarks} maxLength={500} placeholder="e.g. Stitching defect" onChange={(e) => setRemarks(e.target.value)} />
        </Field>
      </div>
      <div className="mt">
        <DataTable
          head={["Style no", "Product", "Moved to main", "Return qty", "Unit rate", "Line total"]}
          rowKeys={r.products.map((p) => p._id)}
          rows={r.products.map((p) => {
            const err = qtyErr(p);
            return [
              <span key="s" className="mono">{p.styleNo}</span>,
              p.productName,
              movedOf(p),
              <div key="q">
                <Input
                  className={`sm ${err ? "input-error" : ""}`}
                  type="number"
                  min={Math.max(1, movedOf(p))}
                  max={maxOf(p)}
                  value={qtys[p._id] ?? ""}
                  aria-invalid={!!err}
                  onChange={(e) => setQtys({ ...qtys, [p._id]: e.target.value })}
                />
                {err && <small className="field-error">{err}</small>}
              </div>,
              aed(p.unitPrice),
              aed(qtyOf(p) * p.unitPrice),
            ];
          })}
        />
      </div>
      <div className="grid mt">
        <Field label="Return total">
          <Value strong>
            {aed(newTotal)}
            {Math.abs(newTotal - oldTotal) > 0.005 && <small className="muted"> (was {aed(oldTotal)})</small>}
          </Value>
        </Field>
      </div>
      <Notice>Saving updates the invoice&apos;s returns, net amount and balance.</Notice>
    </Modal>
  );
}
