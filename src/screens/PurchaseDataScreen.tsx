"use client";

import { useState } from "react";
import Card from "@/components/Card";
import Combo from "@/components/Combo";
import DataTable from "@/components/DataTable";
import { Field } from "@/components/Field";
import LoadState from "@/components/LoadState";
import Notice from "@/components/Notice";
import PageHeader from "@/components/PageHeader";
import PageSkeleton from "@/components/PageSkeleton";
import StatCard, { StatGrid } from "@/components/StatCard";
import { useApi } from "@/hooks/useApi";
import { getAllPurchaseEntries } from "@/services/PurchaseServices";
import { getPurchaseReport, getPurchaseReportTotals } from "@/services/ReportServices";
import { getQualityCheckByPurchase } from "@/services/QualityCheckServices";
import type { QualityCheck } from "@/types";
import { purchaseOptions, vendorName } from "@/utils/Display";
import { inr, plural, sum } from "@/utils/Format";

export default function PurchaseDataScreen() {
  const q = useApi(getAllPurchaseEntries);
  const totals = useApi(getPurchaseReportTotals);
  // The totals API has no discount figure; voucher discounts come with each invoice in the purchase report.
  const report = useApi(getPurchaseReport);
  const [inv, setInv] = useState("");
  const p = q.data?.find((x) => x._id === inv);
  const done = p?.qcStatus === "Done";
  const qc = useApi<QualityCheck | null>(() => (p && done ? getQualityCheckByPurchase(p._id) : Promise.resolve(null)), [p?._id, done]);

  if (!q.data) return <LoadState error={q.error} onRetry={q.reload} />;
  const data = qc.data && qc.data.purchaseEntry._id === p?._id ? qc.data : null;
  const t = totals.data;
  // Vendors are owed the post-QC payable. The API's totalBalanceAmount sums every voucher's running balance and
  // skips invoices with no payments yet, so derive the balance from payable − discount − paid instead
  // (the same as Dashboard / Vendors outstanding).
  const discount = sum(report.data ?? [], (r) => sum(r.paymentEntries ?? [], (e) => e.discount ?? 0));
  const balance = t && report.data ? Math.max(0, t.payableAfterQC - discount - t.totalPaidAmount) : null;
  // Damaged / available only cover invoices whose QC is done; the purchase total covers every invoice.
  // Pieces still waiting for QC make up the difference: purchase = damaged + available + pending QC.
  const pending = q.data.filter((x) => x.qcStatus !== "Done");
  const pendingQty = sum(pending, (x) => x.totalProductQty);

  return (
    <>
      <PageHeader eyebrow="Purchase" title="Purchase Data" subtitle="Approved vs damaged items and payable amount after QC" />
      {t && (
        <StatGrid>
          <StatCard label="Total purchase qty" value={t.totalProductQtyBeforeQualityCheck} icon="box" tone="info" hint="All purchase invoices" />
          <StatCard label="Pending QC qty" value={pendingQty} icon="clock" tone="warning" hint={`${plural(pending.length, "invoice")} not yet quality checked`} />
          <StatCard label="Total damage qty" value={t.totalDamagedQty} icon="alert" tone="danger" hint="From completed QC" />
          <StatCard label="Available qty after QC" value={t.availableQtyAfterQC} icon="layers" tone="info" hint="Purchase − damage − pending QC" />
          <StatCard label="Total amount" value={t.totalIncludingGSTBeforeQualityCheck} format={inr} icon="rupee" tone="primary" />
          <StatCard label="Payable after QC" value={t.payableAfterQC} format={inr} icon="rupee" tone="primary" />
          <StatCard label="Total paid amount" value={t.totalPaidAmount} format={inr} icon="wallet" tone="success" />
          <StatCard label="Total discount" value={discount} format={inr} icon="sparkle" tone="info" />
          <StatCard label="Total balance" value={balance ?? "—"} format={inr} icon="clock" tone="warning" />
        </StatGrid>
      )}
      <Card title="Select invoice" icon="search">
        <Field label="Invoice no" style={{ maxWidth: 460 }}>
          <Combo options={purchaseOptions(q.data)} value={inv} onChange={setInv} placeholder="Search invoice…" />
        </Field>
      </Card>

      {p && !done && (
        <Notice tone="warn">
          Quality check is pending for <b>{p.invoiceNo}</b>. Payable amount appears after QC is completed.
        </Notice>
      )}

      {p && done && !data && (qc.error ? <LoadState error={qc.error} onRetry={qc.reload} /> : <PageSkeleton />)}

      {p && done && data && (
        <div key={p._id} className="reveal">
          <StatGrid>
            <StatCard label="Vendor" value={vendorName(data.purchaseEntry.vendor)} icon="truck" tone="primary" />
            <StatCard label="Available qty after QC" value={data.summary.availableQtyAfterQC} icon="box" tone="info" />
            <StatCard label="Actual bill amount" value={data.purchaseEntry.totalIncludingGST} format={inr} icon="receipt" tone="primary" hint="Vendor's bill incl. GST" />
            <StatCard label="Damaged qty" value={data.summary.damagedQty} icon="alert" tone="danger" />
            <StatCard label="Payable after QC" value={data.summary.payableAfterQC} format={inr} icon="rupee" tone="success" />
          </StatGrid>
          <Card title="Approved products" icon="check">
            <DataTable
              head={["Product", "Qty", "Per pc rate", "Amount"]}
              rows={data.approvedProducts.map((i) => [<b key="n">{i.productName}</b>, i.qty, inr(i.rate), <span key="a" className="amount ok">{inr(i.amount)}</span>])}
            />
          </Card>
          <Card title="Damaged products" icon="alert">
            <DataTable
              head={["Product", "Qty", "Per pc rate", "Amount"]}
              empty="No damaged items"
              rows={data.damagedProducts.map((i) => [<b key="n">{i.productName}</b>, i.qty, inr(i.rate), <span key="a" className="amount bad">{inr(i.amount)}</span>])}
            />
          </Card>
          <Notice>
            Payable = approved value adjusted for GST ({inr(data.purchaseEntry.totalIncludingGST)} invoice total). This amount is posted to{" "}
            <b>{vendorName(data.purchaseEntry.vendor)}</b>&apos;s payment history.
          </Notice>
        </div>
      )}
    </>
  );
}
