"use client";

import { useState } from "react";
import Badge from "@/components/Badge";
import Button from "@/components/Button";
import Card from "@/components/Card";
import DataTable from "@/components/DataTable";
import { Field, Input, RequiredLegend } from "@/components/Field";
import Icon from "@/components/Icon";
import InfoItem from "@/components/InfoItem";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import PhoneInput from "@/components/PhoneInput";
import { useUI } from "@/components/UIProvider";
import { useApi } from "@/hooks/useApi";
import { useSubmit } from "@/hooks/useSubmit";
import { createVendor, getAllVendors, getVendorDetails } from "@/services/VendorServices";
import type { Vendor, VendorLedgerEntry } from "@/types";
import { BAL_EPS, fmtDate, initials, inr, isoDay, today } from "@/utils/Format";
import { vendorLedgerPdf } from "@/utils/VendorLedgerPdf";
import {
  ACCOUNT_NO_MAX,
  accountNoError,
  BANK_NAME_INVALID_CHARS,
  BANK_NAME_MAX,
  bankNameError,
  fullPhone,
  ifscError,
  NAME_INVALID_CHARS,
  nameError,
  type PhoneCountry,
  phoneError,
  samePhone,
} from "@/utils/Validation";

const EMPTY = { name: "", cc: "IN" as PhoneCountry, contact: "", bank: "", acc: "", ifsc: "" };

const norm = (s?: string) => (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** Existing vendors clashing with the form's name, contact or account no. Older contacts may lack a dial code. */
const duplicates = (vendors: Vendor[], f: typeof EMPTY) => {
  const name = norm(f.name);
  const acc = norm(f.acc);
  const byName = name ? vendors.find((v) => norm(v.vendorName) === name) : undefined;
  const byContact = vendors.find((v) => samePhone(v.contactNo, f.contact, f.cc));
  const byAcc = acc ? vendors.find((v) => norm(v.accountNo) === acc) : undefined;
  return {
    name: byName ? `Vendor "${byName.vendorName}" already exists` : null,
    contact: byContact ? `Contact no is already used by vendor "${byContact.vendorName}"` : null,
    acc: byAcc ? `Account no is already used by vendor "${byAcc.vendorName}"` : null,
  };
};

export default function VendorsScreen() {
  const { toast } = useUI();
  const { busy, run } = useSubmit();
  const q = useApi(getAllVendors);
  const [creating, setCreating] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [detail, setDetail] = useState<string | null>(null);

  if (detail) return <VendorDetail id={detail} onBack={() => setDetail(null)} />;
  if (!q.data) return <LoadState error={q.error} onRetry={q.reload} />;
  const vendors = q.data;
  const dup = duplicates(vendors, f);
  const nameErr = (f.name.trim() ? nameError(f.name, "Vendor name") : null) ?? dup.name;
  const contactErr = phoneError(f.contact, f.cc, "Contact no") ?? dup.contact;
  const bankErr = bankNameError(f.bank);
  const accErr = accountNoError(f.acc) ?? dup.acc;
  const ifscErr = ifscError(f.ifsc);
  const openForm = (open: boolean) => {
    setF(EMPTY);
    setCreating(open);
  };

  const save = () => {
    const v = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.trim()])) as typeof EMPTY;
    const err = nameError(v.name, "Vendor name") ?? nameErr;
    if (err) return toast(err, "error");
    const fieldErr = contactErr ?? bankErr ?? accErr ?? ifscErr;
    if (fieldErr) return toast(fieldErr, "error");
    run(async () => {
      // Only vendor name is mandatory; the API still expects the other fields as (possibly empty) strings.
      await createVendor({ vendorName: v.name, contactNo: fullPhone(v.contact, v.cc), bankName: v.bank, accountNo: v.acc, ifsc: v.ifsc });
      openForm(false);
      toast("Vendor saved");
      q.reload();
    });
  };

  return (
    <>
      <PageHeader
        eyebrow="Masters"
        title="Vendors"
        subtitle="Vendor master with outstanding balances"
        actions={
          !creating && (
            <Button icon="plus" onClick={() => openForm(true)}>
              Add vendor
            </Button>
          )
        }
      />
      {creating && (
        <Card title="Add vendor" icon="plus">
          <div className="grid">
            <Field label="Vendor name" required>
              <Input
                value={f.name}
                onChange={(e) => setF({ ...f, name: e.target.value.replace(NAME_INVALID_CHARS, "") })}
                className={nameErr ? "input-error" : ""}
                aria-invalid={!!nameErr}
                aria-required
              />
              {nameErr && <small className="field-error">{nameErr}</small>}
            </Field>
            <Field label="Contact no">
              <PhoneInput country={f.cc} value={f.contact} onChange={(cc, contact) => setF({ ...f, cc, contact })} error={contactErr} />
            </Field>
            <Field label="Bank name">
              <Input
                value={f.bank}
                onChange={(e) => setF({ ...f, bank: e.target.value.replace(BANK_NAME_INVALID_CHARS, "") })}
                maxLength={BANK_NAME_MAX}
                placeholder="e.g. State Bank of India"
                className={bankErr ? "input-error" : ""}
                aria-invalid={!!bankErr}
              />
              {bankErr && <small className="field-error">{bankErr}</small>}
            </Field>
            <Field label="Account no">
              <Input
                value={f.acc}
                onChange={(e) => setF({ ...f, acc: e.target.value.replace(/\D/g, "") })}
                maxLength={ACCOUNT_NO_MAX}
                inputMode="numeric"
                placeholder="9–18 digits"
                className={accErr ? "input-error" : ""}
                aria-invalid={!!accErr}
              />
              {accErr && <small className="field-error">{accErr}</small>}
            </Field>
            <Field label="IFSC">
              <Input
                value={f.ifsc}
                onChange={(e) => setF({ ...f, ifsc: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })}
                maxLength={11}
                placeholder="e.g. HDFC0001234"
                className={ifscErr ? "input-error" : ""}
                aria-invalid={!!ifscErr}
              />
              {ifscErr && <small className="field-error">{ifscErr}</small>}
            </Field>
          </div>
          <div className="actions">
            <Button icon="check" onClick={save} disabled={busy}>
              Save vendor
            </Button>
            <Button variant="ghost" onClick={() => openForm(false)} disabled={busy}>
              Cancel
            </Button>
            <RequiredLegend />
          </div>
        </Card>
      )}

      <Card title="Vendor list" icon="truck">
        <DataTable
          head={["Vendor", "Contact", "Bank / Account", "Outstanding"]}
          rowKeys={vendors.map((v) => v._id)}
          rows={vendors.map((v) => {
            const out = v.outstandingAmount ?? 0;
            return [
              <button key="n" className="link person" onClick={() => setDetail(v._id)}>
                <span className="avatar">{initials(v.vendorName)}</span>
                {v.vendorName}
              </button>,
              v.contactNo || "—",
              // Older records can hold very long values; clip them so the row keeps its shape (full text on hover).
              <span key="b" className="cell-clip" title={`${v.bankName || "—"} · ${v.accountNo || "—"}`}>
                {v.bankName || "—"} · {v.accountNo || "—"}
              </span>,
              <span key="o" className={`amount ${out > BAL_EPS ? "bad" : "ok"}`}>
                {inr(out)}
              </span>,
            ];
          })}
        />
      </Card>
    </>
  );
}

const LEDGER_HEAD = ["Date", "Entry", "Reference", "Discount", "Paid", "Running outstanding"];

const fileSafe = (s: string) => s.replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "");

function VendorDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { toast } = useUI();
  const q = useApi(() => getVendorDetails(id), [id]);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  /** Checked rows, by their index in the payment history. */
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const back = (
    <Button variant="ghost" icon="arrowLeft" onClick={onBack}>
      All vendors
    </Button>
  );
  if (!q.data)
    return (
      <>
        <PageHeader eyebrow="Vendor" title="Vendor" actions={back} />
        <LoadState error={q.error} onRetry={q.reload} />
      </>
    );
  const { vendor: v, outstandingAmount, purchases, paymentHistory } = q.data;

  const rangeErr = from && to && from > to ? "From date must be on or before the To date." : "";
  const term = search.trim().toLowerCase();
  const inDateRange = (day: string) => rangeErr || ((!from || day >= from) && (!to || day <= to));
  // Last purchase details filtered by date and invoice no search.
  const shownPurchases = purchases.filter((p) => {
    const day = isoDay(p.purchaseDate);
    return (
      inDateRange(day) &&
      (!term || p.invoiceNo.toLowerCase().includes(term))
    );
  });
  // Payment history lists payments only; "Payable after QC" entries stay out.
  const shown = paymentHistory
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => {
      const day = isoDay(l.date);
      return (
        l.type === "Payment" &&
        (!term || l.reference.toLowerCase().includes(term)) &&
        inDateRange(day)
      );
    });
  const filtered = !!(term || from || to);
  // Only rows still visible under the current filters count as checked.
  const picked = shown.filter(({ i }) => checked.has(i));
  const allPicked = shown.length > 0 && picked.length === shown.length;

  const toggle = (i: number, on: boolean) => {
    const next = new Set(checked);
    if (on) next.add(i);
    else next.delete(i);
    setChecked(next);
  };
  const toggleAll = (on: boolean) => {
    const next = new Set(checked);
    shown.forEach(({ i }) => (on ? next.add(i) : next.delete(i)));
    setChecked(next);
  };
  const clear = () => {
    setSearch("");
    setFrom("");
    setTo("");
  };

  const download = (entries: VendorLedgerEntry[]) => {
    const period = !rangeErr && (from || to) ? `${from ? fmtDate(from) : "Start"} to ${to ? fmtDate(to) : fmtDate(today())}` : "All dates";
    const name =
      entries.length === 1
        ? `${fileSafe(v.vendorName)}_${fileSafe(entries[0]!.reference) || "Entry"}_${isoDay(entries[0]!.date)}`
        : `${fileSafe(v.vendorName)}_Payment_History_${today()}`;
    try {
      vendorLedgerPdf(v, entries, period).save(name);
    } catch {
      toast("Couldn't create the PDF", "error");
    }
  };

  return (
    <>
      <PageHeader eyebrow="Vendor" title={v.vendorName} subtitle="Vendor details & payment history" actions={back} />
      <Card>
        <div className="info-grid">
          <InfoItem icon="phone" label="Contact" value={v.contactNo || "—"} />
          <InfoItem icon="bank" label="Bank" value={v.bankName || "—"} />
          <InfoItem icon="file" label="Account no / IFSC" value={`${v.accountNo || "—"} · ${v.ifsc || "—"}`} />
          <div className="info-item">
            <span className="card-icon" style={{ background: "var(--c-danger-soft)", color: "var(--c-danger)" }}>
              <Icon name="rupee" size={17} />
            </span>
            <div>
              <small>Outstanding amount</small>
              <b className="big">{inr(outstandingAmount)}</b>
            </div>
          </div>
        </div>
      </Card>

      <Card
        title="Last purchase details"
        icon="cart"
        action={
          <div className="actions" style={{ marginTop: 0, gap: 6 }}>
            {filtered && (
              <Button variant="ghost" size="sm" icon="x" onClick={clear}>
                Clear filters
              </Button>
            )}
            <Button size="sm" icon="download" disabled={!picked.length} onClick={() => download(picked.map(({ l }) => l))}>
              Download selected{picked.length ? ` (${picked.length})` : ""}
            </Button>
          </div>
        }
      >
        <div className="grid">
          <Field label="Search">
            <Input value={search} placeholder="Search invoice no / reference…" onChange={(e) => setSearch(e.target.value)} />
          </Field>
          <Field label="From date">
            <Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="To date" error={rangeErr}>
            <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        <div className="mt">
        <DataTable
          head={["Invoice no", "Date", "Actual billing", "Payable amount", "Paid amount", "Balance amount", "Status"]}
          empty={filtered ? "No matching purchases found" : "No purchases yet"}
          rowKeys={shownPurchases.map((p) => p._id)}
          rows={shownPurchases.map((p) => {
            const qc = p.qcStatus === "Done";
            return [
              <span key="i" className="mono">{p.invoiceNo}</span>,
              fmtDate(p.purchaseDate),
              p.actualBilling != null ? inr(p.actualBilling) : "—",
              inr(p.invoiceAmount),
              inr(p.paidAmount),
              qc && p.balanceAmount !== null ? <span key="b" className="amount">{inr(p.balanceAmount)}</span> : "—",
              qc ? <Badge key="s" tone="ok">QC done</Badge> : <Badge key="s" tone="warn">QC pending</Badge>,
            ];
          })}
        />
        </div>
      </Card>

      <Card title="Payment history" icon="clock">
        <DataTable
            head={[
              <input
                key="all"
                type="checkbox"
                aria-label="Select all entries"
                checked={allPicked}
                disabled={!shown.length}
                ref={(el) => {
                  if (el) el.indeterminate = picked.length > 0 && !allPicked;
                }}
                onChange={(e) => toggleAll(e.target.checked)}
              />,
              ...LEDGER_HEAD,
              "",
            ]}
            empty={filtered ? "No matching entries found" : "No payment history yet"}
            rowKeys={shown.map(({ i }) => i)}
            rows={shown.map(({ l, i }) => [
              <input
                key="c"
                type="checkbox"
                aria-label={`Select ${l.reference}`}
                checked={checked.has(i)}
                onChange={(e) => toggle(i, e.target.checked)}
              />,
              fmtDate(l.date),
              <Badge key="t" tone="ok">{l.type}</Badge>,
              <span key="r" className="mono">{l.reference}</span>,
              l.discount ? inr(l.discount) : "",
              l.paid ? inr(l.paid) : "",
              <span key="run" className="amount">{inr(l.runningOutstanding)}</span>,
              <Button key="d" variant="ghost" size="sm" icon="download" title="Download PDF" aria-label="Download PDF" onClick={() => download([l])} />,
            ])}
          />
      </Card>
    </>
  );
}
