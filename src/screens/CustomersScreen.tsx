"use client";

import { useState } from "react";
import Button from "@/components/Button";
import Card from "@/components/Card";
import DataTable from "@/components/DataTable";
import { Field, Input, RequiredLegend } from "@/components/Field";
import Icon from "@/components/Icon";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import PhoneInput from "@/components/PhoneInput";
import StatCard, { StatGrid } from "@/components/StatCard";
import { useUI } from "@/components/UIProvider";
import { useApi } from "@/hooks/useApi";
import { useSubmit } from "@/hooks/useSubmit";
import { ApiError } from "@/services/ApiClient";
import { getAllBillings } from "@/services/BillingServices";
import { createCustomer, getAllCustomers, getCustomerStatement, type StatementFilter } from "@/services/CustomerServices";
import { getAllReturnInvoices } from "@/services/UaeStoreServices";
import type { ReturnInvoice, StatementInvoice } from "@/types";
import { customerStatementPdf } from "@/utils/CustomerStatementPdf";
import { aed, BAL_EPS, byDateDesc, fmtDate, initials, isoDay, today } from "@/utils/Format";
import { emailError, fullPhone, NAME_INVALID_CHARS, nameError, type PhoneCountry, phoneError, samePhone } from "@/utils/Validation";

// Billing is in AED, so new customers default to a UAE number.
const EMPTY = { name: "", cc: "AE" as PhoneCountry, contact: "", waCc: "AE" as PhoneCountry, wa: "", addr: "", email: "" };

export default function CustomersScreen() {
  const { toast } = useUI();
  const { busy, run } = useSubmit();
  const q = useApi(getAllCustomers);
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [f, setF] = useState(EMPTY);
  // A duplicate the API reported for a number we could not match locally (e.g. stored in another format).
  const [waTaken, setWaTaken] = useState<string | null>(null);
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  if (detail) return <CustomerDetail id={detail} onBack={() => setDetail(null)} />;
  if (!q.data) return <LoadState error={q.error} onRetry={q.reload} />;
  const customers = q.data;
  // Same name ignoring case and extra spaces, as vendors do ("QA-TEST Customer" = "qa-test customer").
  const norm = (s?: string) => (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  const sameName = f.name.trim() ? customers.find((c) => norm(c.name) === norm(f.name)) : undefined;
  const nameErr = f.name.trim() ? (nameError(f.name, "Customer name") ?? (sameName ? `Customer "${sameName.name}" already exists` : null)) : null;
  const sameContact = customers.find((c) => samePhone(c.contactNo, f.contact, f.cc));
  const contactErr =
    phoneError(f.contact, f.cc, "Contact no") ?? (sameContact ? `Contact no is already used by customer "${sameContact.name}"` : null);
  const waFull = fullPhone(f.wa, f.waCc);
  const sameWa = customers.find((c) => samePhone(c.whatsAppNo, f.wa, f.waCc));
  const waErr =
    phoneError(f.wa, f.waCc, "WhatsApp no") ??
    (sameWa
      ? `WhatsApp no is already used by customer "${sameWa.name}"`
      : waTaken === waFull
        ? "WhatsApp no is already used by another customer"
        : null);
  const emailErr = f.email.trim() ? emailError(f.email) : null;

  const save = () => {
    const c = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()])) as typeof EMPTY;
    const err = nameError(c.name, "Customer name") ?? nameErr;
    if (err) return toast(err, "error");
    if (contactErr) return toast(contactErr, "error");
    if (waErr) return toast(waErr, "error");
    if (emailErr) return toast(emailErr, "error");
    run(async () => {
      // Only name is mandatory; the API still expects the other fields as (possibly empty) strings.
      try {
        await createCustomer({ name: c.name, contactNo: fullPhone(c.contact, c.cc), whatsAppNo: waFull, address: c.addr, email: c.email });
      } catch (e) {
        // Keep the duplicate visible on the field, not just in the toast.
        if (e instanceof ApiError && e.status === 409 && /whatsapp/i.test(e.message) && waFull) setWaTaken(waFull);
        throw e;
      }
      setF(EMPTY);
      setCreating(false);
      toast("Customer created");
      q.reload();
    });
  };

  return (
    <>
      <PageHeader
        eyebrow="Masters"
        title="Customer Master"
        subtitle="Customers and outstanding balances"
        actions={
          !creating && (
            <Button icon="plus" onClick={() => setCreating(true)}>
              Create new
            </Button>
          )
        }
      />
      {creating && (
        <Card title="New customer" icon="contact">
          <div className="grid">
            <Field label="Name" required>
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
            <Field label="WhatsApp no">
              <PhoneInput country={f.waCc} value={f.wa} onChange={(waCc, wa) => setF({ ...f, waCc, wa })} error={waErr} autoComplete="off" />
            </Field>
            <Field label="Address">
              <Input value={f.addr} onChange={set("addr")} />
            </Field>
            <Field label="Email">
              <Input
                value={f.email}
                onChange={set("email")}
                type="email"
                placeholder="name@gmail.com"
                autoComplete="off"
                className={emailErr ? "input-error" : ""}
                aria-invalid={!!emailErr}
              />
              {emailErr && <small className="field-error">{emailErr}</small>}
            </Field>
          </div>
          <div className="actions">
            <Button icon="check" onClick={save} disabled={busy || !!(nameErr || contactErr || waErr || emailErr)}>
              Save
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setF(EMPTY);
                setCreating(false);
              }}
            >
              Cancel
            </Button>
            <RequiredLegend />
          </div>
        </Card>
      )}
      <Card title="Customers" icon="users">
        <DataTable
          head={["Sl no", "Customer name", "Contact no", "WhatsApp no", "Email", "Outstanding amount"]}
          rowKeys={customers.map((c) => c._id)}
          rows={customers.map((c, i) => {
            const out = c.outstandingAmount ?? 0;
            return [
              i + 1,
              <button key="n" className="link person" onClick={() => setDetail(c._id)}>
                <span className="avatar">{initials(c.name)}</span>
                {c.name}
              </button>,
              c.contactNo || "—",
              c.whatsAppNo || "—",
              c.email || "—",
              <span key="o" className={`amount ${out > BAL_EPS ? "bad" : "ok"}`}>
                {aed(out)}
              </span>,
            ];
          })}
        />
      </Card>
    </>
  );
}

const STATUS: Record<"all" | "paid" | "out", StatementFilter> = { all: "all", paid: "paid", out: "outstanding" };

const fileSafe = (s: string) => s.replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "");

function CustomerDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { toast } = useUI();
  const [status, setStatus] = useState<"all" | "paid" | "out">("all");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  /** Checked invoices, by id. */
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const q = useApi(() => getCustomerStatement(id, STATUS[status]), [id, status]);
  // invoice count is over every invoice, not just the filtered statement
  const all = useApi(() => getAllBillings(id), [id]);
  // Return dates aren't on the statement; look them up from the return invoices.
  const returns = useApi(getAllReturnInvoices);
  const back = (
    <Button variant="ghost" icon="arrowLeft" onClick={onBack}>
      All customers
    </Button>
  );
  if (!q.data)
    return (
      <>
        <PageHeader eyebrow="Customer" title="Customer" actions={back} />
        <LoadState error={q.error} onRetry={q.reload} />
      </>
    );
  const { customer: c, outstandingAmount, invoices } = q.data;
  const returnsOf = new Map<string, ReturnInvoice[]>();
  for (const r of returns.data ?? []) {
    const key = r.invoice?._id ?? r.invoiceNo;
    returnsOf.set(key, [...(returnsOf.get(key) ?? []), r]);
  }
  /** Latest return first; several returns on one invoice show every date. */
  const returnDates = (inv: { _id: string; invoiceNo: string }) =>
    [...(returnsOf.get(inv._id) ?? returnsOf.get(inv.invoiceNo) ?? [])].sort((a, b) => byDateDesc(a.returnDate, b.returnDate)).map((r) => fmtDate(r.returnDate));

  const rangeErr = from && to && from > to ? "From date must be on or before the To date." : "";
  const term = search.trim().toLowerCase();
  const shown = invoices.filter((b) => {
    const day = isoDay(b.date);
    return (!term || b.invoiceNo.toLowerCase().includes(term)) && (rangeErr || ((!from || day >= from) && (!to || day <= to)));
  });
  const filtered = !!(term || from || to || status !== "all");
  // Only invoices still visible under the current filters count as checked.
  const picked = shown.filter((b) => checked.has(b._id));
  const allPicked = shown.length > 0 && picked.length === shown.length;

  const toggle = (key: string, on: boolean) => {
    const next = new Set(checked);
    if (on) next.add(key);
    else next.delete(key);
    setChecked(next);
  };
  const toggleAll = (on: boolean) => {
    const next = new Set(checked);
    shown.forEach((b) => (on ? next.add(b._id) : next.delete(b._id)));
    setChecked(next);
  };
  const clear = () => {
    setStatus("all");
    setSearch("");
    setFrom("");
    setTo("");
  };

  const download = (list: StatementInvoice[]) => {
    const period = !rangeErr && (from || to) ? `${from ? fmtDate(from) : "Start"} to ${to ? fmtDate(to) : fmtDate(today())}` : "All dates";
    const name =
      list.length === 1 ? `${fileSafe(c.name)}_Statement_${fileSafe(list[0]!.invoiceNo)}` : `${fileSafe(c.name)}_Statement_${today()}`;
    try {
      customerStatementPdf(c, list, returnDates, period).save(name);
    } catch {
      toast("Couldn't create the PDF", "error");
    }
  };

  return (
    <>
      <PageHeader eyebrow="Customer" title={c.name} subtitle={[c.contactNo, c.email, c.address].filter(Boolean).join(" · ") || undefined} actions={back} />
      <StatGrid>
        <StatCard label="Outstanding amount" value={outstandingAmount} format={aed} icon="rupee" tone="danger" />
        <StatCard label="Invoices" value={all.data?.length ?? "—"} icon="receipt" tone="primary" />
        <StatCard label="WhatsApp" value={c.whatsAppNo || "—"} icon="phone" tone="success" />
      </StatGrid>
      <Card
        title="Statement"
        icon="file"
        action={
          <div className="actions" style={{ marginTop: 0, gap: 6 }}>
            {filtered && (
              <Button variant="ghost" size="sm" icon="x" onClick={clear}>
                Clear filters
              </Button>
            )}
            <Button size="sm" icon="download" disabled={!picked.length} onClick={() => download(picked)}>
              Download selected{picked.length ? ` (${picked.length})` : ""}
            </Button>
          </div>
        }
      >
        <div className="grid">
          <Field label="Search">
            <Input value={search} placeholder="Search by invoice no…" onChange={(e) => setSearch(e.target.value)} />
          </Field>
          <Field label="From date">
            <Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="To date" error={rangeErr}>
            <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Field label="Show">
            <div className="select-wrap">
              <select className="input" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                <option value="all">All invoices</option>
                <option value="paid">Paid invoices</option>
                <option value="out">Outstanding invoices</option>
              </select>
              <Icon name="chevronDown" size={16} className="select-caret" />
            </div>
          </Field>
        </div>
        <div className="mt">
          <DataTable
            head={[
              <input
                key="all"
                type="checkbox"
                aria-label="Select all invoices"
                checked={allPicked}
                disabled={!shown.length}
                ref={(el) => {
                  if (el) el.indeterminate = picked.length > 0 && !allPicked;
                }}
                onChange={(e) => toggleAll(e.target.checked)}
              />,
              "Invoice no",
              "Invoice date",
              "Invoice amount",
              "Received amount",
              "Balance",
              "Return date",
              "Return value",
              "Paid amount",
              "",
            ]}
            empty={filtered ? "No matching invoices found" : "No invoices yet"}
            rowKeys={shown.map((b) => b._id)}
            rows={shown.map((b) => {
              const dates = b.returnAmount > 0 ? returnDates(b) : [];
              return [
                <input
                  key="c"
                  type="checkbox"
                  aria-label={`Select ${b.invoiceNo}`}
                  checked={checked.has(b._id)}
                  onChange={(e) => toggle(b._id, e.target.checked)}
                />,
                <span key="n" className="mono">{b.invoiceNo}</span>,
                fmtDate(b.date),
                aed(b.invoiceTotal),
                // Receipt entries after billing; the amount paid at billing is in Paid amount.
                aed(b.receivedAmount),
                <span
                  key="b"
                  className="amount"
                  title={(b.refundedAmount ?? 0) > 0.005 ? `${aed(b.refundedAmount ?? 0)} refunded to the customer on return` : undefined}
                >
                  {aed(b.balanceAmount)}
                </span>,
                dates.length ? dates.join(", ") : b.returnAmount > 0 && !returns.data && !returns.error ? "…" : "—",
                b.returnAmount > 0 ? <span key="rv" className="amount bad">{aed(b.returnAmount)}</span> : "—",
                aed(b.paidAmount ?? 0),
                <Button key="d" variant="ghost" size="sm" icon="download" title="Download PDF" aria-label="Download PDF" onClick={() => download([b])} />,
              ];
            })}
          />
        </div>
      </Card>
    </>
  );
}
