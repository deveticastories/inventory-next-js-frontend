"use client";

import { useState } from "react";
import Button from "@/components/Button";
import Card from "@/components/Card";
import DataTable from "@/components/DataTable";
import { Field, Input, RequiredLegend } from "@/components/Field";
import ListBlock, { useListFilter } from "@/components/ListBlock";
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
import { totalPaid } from "@/utils/Display";
import { aed, BAL_EPS, fmtDate, initials } from "@/utils/Format";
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

function CustomerDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const filter = useListFilter<"all" | "paid" | "out">("all");
  const q = useApi(() => getCustomerStatement(id, STATUS[filter.s]), [id, filter.s]);
  // invoice count is over every invoice, not just the filtered statement
  const all = useApi(() => getAllBillings(id), [id]);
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

  return (
    <>
      <PageHeader eyebrow="Customer" title={c.name} subtitle={[c.contactNo, c.email, c.address].filter(Boolean).join(" · ") || undefined} actions={back} />
      <StatGrid>
        <StatCard label="Outstanding amount" value={outstandingAmount} format={aed} icon="rupee" tone="danger" />
        <StatCard label="Invoices" value={all.data?.length ?? "—"} icon="receipt" tone="primary" />
        <StatCard label="WhatsApp" value={c.whatsAppNo || "—"} icon="phone" tone="success" />
      </StatGrid>
      <Card title="Statement" icon="file">
        <ListBlock
          title={`Customer statement — ${c.name}`}
          filter={filter}
          sorts={[
            ["all", "Show: All invoices"],
            ["paid", "Show: Paid invoices"],
            ["out", "Show: Outstanding invoices"],
          ]}
          head={["Invoice no", "Invoice date", "Invoice amount", "Received amount", "Balance amount", "Refund due"]}
          rowKeys={invoices.map((b) => b._id)}
          rows={invoices.map((b) => [
            <span key="n" className="mono">{b.invoiceNo}</span>,
            fmtDate(b.date),
            aed(b.netAmount),
            aed(totalPaid(b)),
            <span key="b" className="amount">{aed(b.balanceAmount)}</span>,
            (b.refundDue ?? 0) > 0 ? <b key="r">{aed(b.refundDue ?? 0)}</b> : "—",
          ])}
        />
      </Card>
    </>
  );
}
