"use client";

import { useState } from "react";
import Badge from "@/components/Badge";
import Button from "@/components/Button";
import Card from "@/components/Card";
import Combo from "@/components/Combo";
import DataTable from "@/components/DataTable";
import { Field, Input, RequiredLegend, Value } from "@/components/Field";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { useUI } from "@/components/UIProvider";
import { useApi } from "@/hooks/useApi";
import { useSubmit } from "@/hooks/useSubmit";
import { getAllExpenses } from "@/services/ExpenseServices";
import { createPackingList, getAllPackingLists, getPackableProducts, getPackableVendors } from "@/services/PackingServices";
import type { PackingList, PackingVendorAvailability } from "@/types";
import { downloadExcel } from "@/utils/Excel";
import { fmtDate, inr, nextCode, num, sum, today } from "@/utils/Format";
import { cleanStyleNo, salaryError, STYLE_NO_MAX, styleNoError } from "@/utils/Validation";

type Staged = { style: string; product: string; vendor: string; vendorName: string; qty: number };

export default function PackingListScreen() {
  const [open, setOpen] = useState(false);
  const q = useApi(getAllPackingLists);

  if (!q.data) return <LoadState error={q.error} onRetry={q.reload} />;
  const lists = q.data;

  return (
    <>
      <PageHeader
        eyebrow="India"
        title="Packing List"
        subtitle="Pack styles from TRP_MAIN STORE for shipment to UAE"
        actions={
          !open && (
            <Button icon="plus" onClick={() => setOpen(true)}>
              Add new
            </Button>
          )
        }
      />
      {open && (
        <PackingForm
          lists={lists}
          onCancel={() => setOpen(false)}
          onCreated={() => {
            setOpen(false);
            q.reload();
          }}
        />
      )}
      <Card title="Packing lists" icon="package">
        <DataTable
          head={["Packing ID", "Date", "Styles", "Total qty", "Salary", "Expenses attached", "Status"]}
          empty="No packing lists yet"
          rowKeys={lists.map((k) => k._id)}
          rows={lists.map((k) => [
            <span key="i" className="mono">{k.packingId}</span>,
            fmtDate(k.packingDate),
            k.styles.map((l) => l.styleNo).join(", "),
            k.totalQty,
            inr(k.salary),
            inr(k.totalExpense),
            k.packingListStatus === "Completed" ? <Badge key="s" tone="ok">Transferred</Badge> : <Badge key="s" tone="warn">In transit queue</Badge>,
          ])}
        />
      </Card>
    </>
  );
}

function PackingForm({ lists, onCancel, onCreated }: { lists: PackingList[]; onCancel: () => void; onCreated: () => void }) {
  const { toast, confirm } = useUI();
  const { busy, run } = useSubmit();
  const [date, setDate] = useState(today);
  const [salary, setSalary] = useState("");
  // a blank salary is only flagged once the user tries to create the list
  const [triedCreate, setTriedCreate] = useState(false);
  const [exp, setExp] = useState<string[]>([]);
  const [lines, setLines] = useState<Staged[]>([]);
  const [style, setStyle] = useState("");
  const [prod, setProd] = useState("");
  const [ven, setVen] = useState("");
  const [qty, setQty] = useState("");
  // Style no of the staged line being edited (style nos are unique within the list).
  const [editing, setEditing] = useState<string | null>(null);

  const base = useApi(() => Promise.all([getAllExpenses(), getPackableProducts()]));
  // Tag each vendor list with the product it was fetched for: while a new product's lookup is in flight,
  // useApi still holds the previous result (or nothing), which must not be offered as this product's vendors.
  const vq = useApi<{ prod: string; rows: PackingVendorAvailability[] }>(
    async () => ({ prod, rows: prod ? await getPackableVendors(prod) : [] }),
    [prod],
  );

  if (!base.data) return <LoadState error={base.error} onRetry={base.reload} />;
  const [allExpenses, products] = base.data;
  // Only unattached expenses can go on a new packing list; ones used elsewhere are hidden.
  const expenses = allExpenses.filter((e) => e.packingId === "Open");

  const vendorsReady = !!prod && vq.data?.prod === prod;
  const vendors = vendorsReady ? vq.data!.rows : [];
  const vendorsEmpty = !prod
    ? "Pick a product first"
    : vq.error && !vendorsReady
      ? "Couldn't load vendors — pick the product again"
      : vendorsReady
        ? "No vendor has stock of this product"
        : "Loading vendors…";
  // Lines other than the one being edited — its own qty and style no must not count against it.
  const others = lines.filter((l) => l.style !== editing);
  const staged = (n: string, v: string) => sum(others.filter((l) => l.product === n && l.vendor === v), (l) => l.qty);
  const stock = vendors.find((v) => v.vendor._id === ven);
  const avail = prod && stock ? stock.availableQty - staged(prod, ven) : null;
  // Older style nos may be lowercase; compare uppercased so "st-201" and "ST-201" clash.
  const usedStyles = new Set([...lists.flatMap((p) => p.styles.map((s) => s.styleNo)), ...others.map((l) => l.style)].map((s) => s.toUpperCase()));
  const styleErr = styleNoError(style) ?? (usedStyles.has(style.trim()) ? `Style no ${style.trim()} is already used` : null);
  // Salary feeds the Transit costing ("salary + selected" expenses), so a silent ₹0 would skew it.
  const salaryErr = triedCreate || salary ? salaryError(salary) : null;
  const packingId = nextCode("PK-", lists.map((l) => l.packingId));

  const exportExcel = () => {
    if (!lines.length) return toast("Add at least one style", "error");
    downloadExcel(
      `${packingId}-styles`,
      packingId,
      ["Packing ID", "Date", "Style no", "Product", "Vendor", "Qty"],
      [
        ...lines.map((l) => [packingId, fmtDate(date), l.style, l.product, l.vendorName, l.qty]),
        ["", "", "", "", "Total", sum(lines, (l) => l.qty)],
      ],
    );
  };

  const resetLine = () => {
    setEditing(null);
    setStyle("");
    setProd("");
    setVen("");
    setQty("");
  };

  const startEdit = (l: Staged) => {
    setEditing(l.style);
    setStyle(l.style);
    setProd(l.product);
    setVen(l.vendor);
    setQty(String(l.qty));
  };

  const add = () => {
    const st = style.trim(), q = num(qty);
    if (!st || !prod || !ven || q <= 0) return toast("Fill style, product, vendor and qty", "error");
    if (styleErr) return toast(styleErr, "error");
    if (!Number.isInteger(q)) return toast("Qty must be a whole number", "error");
    if (q > (avail ?? 0)) return toast(`Only ${avail} available`, "error");
    const line: Staged = { style: st, product: prod, vendor: ven, vendorName: stock!.vendor.vendorName, qty: q };
    const save = () => {
      if (editing) {
        setLines(lines.map((l) => (l.style === editing ? line : l)));
        toast(`Style ${st} updated`);
      } else {
        setLines([...lines, line]);
      }
      // Start the next style from a clean form.
      resetLine();
    };
    // The same product from the same vendor under another style is allowed, but usually a slip — ask first.
    // An edit that keeps its product and vendor was already confirmed, so it isn't asked again.
    const was = lines.find((l) => l.style === editing);
    const dup = was && was.product === prod && was.vendor === ven ? undefined : others.find((l) => l.product === prod && l.vendor === ven);
    if (!dup) return save();
    confirm(
      <>
        <b>{prod}</b> from <b>{line.vendorName}</b> is already added (style {dup.style}). Are you sure you want to add the same item again?
      </>,
      save,
    );
  };

  const create = () => {
    setTriedCreate(true);
    const err = salaryError(salary);
    if (err) return toast(err, "error");
    if (!lines.length) return toast("Add at least one style", "error");
    run(async () => {
      const pk = await createPackingList({
        packingDate: date,
        salary: num(salary),
        dailyExpenses: exp,
        styles: lines.map((l) => ({ styleNo: l.style, productName: l.product, vendor: l.vendor, qty: l.qty })),
      });
      toast(`${pk.packingId} created — go to Transit`);
      onCreated();
    });
  };

  return (
    <>
      <Card title="New packing list" icon="package">
        <div className="grid">
          <Field label="Packing ID (auto)">
            <Input readOnly value={packingId} />
          </Field>
          <Field label="Packing date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Salary (₹)" required>
            <Input
              type="number"
              min={1}
              step="0.01"
              inputMode="decimal"
              placeholder="e.g. 1500"
              value={salary}
              onChange={(e) => setSalary(e.target.value)}
              onKeyDown={(e) => ["e", "E", "+", "-"].includes(e.key) && e.preventDefault()}
              className={salaryErr ? "input-error" : ""}
              aria-invalid={!!salaryErr}
              aria-required
            />
            {salaryErr && <small className="field-error">{salaryErr}</small>}
          </Field>
        </div>
      </Card>

      <Card title="Attach expenses (from Daily Expenses)" icon="wallet">
        <DataTable
          head={["", "Date", "Expense type", "Mode", "Amount", "Description"]}
          empty="No unattached expenses available"
          rowKeys={expenses.map((e) => e._id)}
          rows={expenses.map((e) => [
            <input
              key="c"
              type="checkbox"
              checked={exp.includes(e._id)}
              onChange={(ev) => setExp(ev.target.checked ? [...exp, e._id] : exp.filter((x) => x !== e._id))}
            />,
            fmtDate(e.date),
            e.expenseType,
            e.paymentType,
            inr(e.amount),
            e.description,
          ])}
        />
      </Card>

      <Card
        title="Add styles"
        icon="layers"
        action={
          <Button variant="ghost" size="sm" icon="download" onClick={exportExcel} disabled={!lines.length}>
            Download Excel
          </Button>
        }
      >
        <div className="row">
          <Field label="Style no">
            <Input
              value={style}
              onChange={(e) => setStyle(cleanStyleNo(e.target.value))}
              maxLength={STYLE_NO_MAX}
              placeholder="e.g. ST-201"
              className={styleErr ? "input-error" : ""}
              aria-invalid={!!styleErr}
            />
            {styleErr && <small className="field-error">{styleErr}</small>}
          </Field>
          <Field label="Product name">
            <Combo
              options={products.map((p) => ({ value: p.productName, label: p.productName }))}
              value={prod}
              onChange={(v) => {
                setProd(v);
                setVen("");
              }}
              placeholder="Search product…"
            />
          </Field>
          <Field label="Vendor name">
            <Combo
              key={prod}
              options={vendors.map((v) => ({ value: v.vendor._id, label: v.vendor.vendorName }))}
              value={ven}
              onChange={setVen}
              placeholder={prod && !vendorsReady && !vq.error ? "Loading vendors…" : "Vendors with this product…"}
              emptyText={vendorsEmpty}
            />
          </Field>
          <Field label="Available qty" style={{ flex: "none", width: 130 }}>
            <Value strong>{avail ?? "—"}</Value>
          </Field>
          <Field label="Enter qty" style={{ flex: "none", width: 120 }}>
            <Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
          </Field>
          <Button icon="check" onClick={add}>
            {editing ? "Update" : "Okay"}
          </Button>
          {editing && (
            <Button variant="ghost" onClick={resetLine}>
              Cancel edit
            </Button>
          )}
        </div>
        <div className="mt">
          <DataTable
            head={["Date", "Style no", "Product", "Vendor", "Qty", ""]}
            empty="No styles added yet"
            rowKeys={lines.map((l) => l.style)}
            rows={lines.map((l) => [
              fmtDate(date),
              <span key="s" className="mono">{l.style}</span>,
              <b key="p">{l.product}</b>,
              l.vendorName,
              l.qty,
              <div key="a" className="actions" style={{ marginTop: 0, gap: 6, flexWrap: "nowrap" }}>
                <Button variant="ghost" size="sm" icon="edit" onClick={() => startEdit(l)} disabled={editing === l.style}>
                  {editing === l.style ? "Editing…" : "Edit"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon="trash"
                  onClick={() => {
                    if (editing === l.style) resetLine();
                    setLines(lines.filter((x) => x.style !== l.style));
                  }}
                >
                  Remove
                </Button>
              </div>,
            ])}
          />
        </div>
        <div className="actions">
          <Button variant="success" icon="package" onClick={create} disabled={busy}>
            Add — create packing list
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <RequiredLegend />
        </div>
      </Card>
    </>
  );
}
