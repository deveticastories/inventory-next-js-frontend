"use client";

import { useState } from "react";
import Badge from "@/components/Badge";
import Button from "@/components/Button";
import Card from "@/components/Card";
import DataTable from "@/components/DataTable";
import { Field, Input } from "@/components/Field";
import Icon from "@/components/Icon";
import LoadState from "@/components/LoadState";
import Notice from "@/components/Notice";
import PackingListPicker from "@/components/PackingListPicker";
import PageHeader from "@/components/PageHeader";
import StatCard, { StatGrid } from "@/components/StatCard";
import { useUI } from "@/components/UIProvider";
import { useApi } from "@/hooks/useApi";
import { setSettings, useSettings } from "@/hooks/useSettings";
import { useSubmit } from "@/hooks/useSubmit";
import { getAllPackingLists, getTransitDetails, transferStylesToUae } from "@/services/PackingServices";
import { updateSettings } from "@/services/SettingsServices";
import type { PackingList, Settings, TransitDetails } from "@/types";
import { aed, inr, num } from "@/utils/Format";

/** Inline errors for the rates form; "" when valid. A 0 rate would break every AED conversion. */
const rateError = (raw: string) =>
  !raw.trim() ? "Enter the exchange rate." : !(Number(raw) > 0) ? "Exchange rate must be greater than 0." : "";
const profitError = (raw: string) =>
  !raw.trim() ? "Enter the profit %." : !(Number(raw) >= 0) ? "Profit % cannot be negative." : "";

/**
 * Loads every packing list plus the transit details of the picked one.
 * Nothing picked → the newest list that still has styles to move, else the newest list.
 */
async function loadTransit(picked?: string): Promise<{ lists: PackingList[]; transit: TransitDetails | null }> {
  const lists = await getAllPackingLists(); // newest first
  const id = picked ?? lists.find((pk) => pk.packingListStatus !== "Completed")?._id ?? lists[0]?._id;
  return { lists, transit: id ? await getTransitDetails(id) : null };
}

export default function TransitScreen() {
  const [picked, setPicked] = useState<string>();
  const q = useApi(() => loadTransit(picked), [picked]);
  const settings = useSettings();
  if (q.data === undefined) return <LoadState error={q.error} onRetry={q.reload} />;
  const { lists, transit } = q.data;
  // Without a packing list the saved rates come from settings, which may arrive later — remount once they do.
  const rates = transit ?? settings;
  // Stay on the list just worked on, even once it is completed, instead of jumping to the next pending one.
  const refresh = (id: string) => (picked === id ? q.reload() : setPicked(id));
  return (
    <Transit
      key={`${rates ? "rates" : "none"}-${transit?.packingList._id ?? ""}`}
      lists={lists}
      transit={transit}
      rates={rates}
      onPick={setPicked}
      refresh={refresh}
    />
  );
}

function Transit({
  lists,
  transit: c,
  rates,
  onPick,
  refresh,
}: {
  lists: PackingList[];
  transit: TransitDetails | null;
  rates: Settings | null;
  onPick: (id: string) => void;
  refresh: (id: string) => void;
}) {
  const { toast, confirm } = useUI();
  const { busy, run } = useSubmit();
  // Start from the saved rates so the form shows what the table is calculated with.
  const [ex, setEx] = useState(rates ? String(rates.exchangeRate) : "");
  const [profit, setProfit] = useState(rates ? String(rates.profitPercent) : "");
  const [sel, setSel] = useState<string[]>([]);

  const exErr = rateError(ex);
  const profitErr = profitError(profit);

  const saveRates = () => {
    if (exErr || profitErr) return toast(exErr || profitErr, "error");
    const e = num(ex), p = num(profit);
    run(async () => {
      setSettings(await updateSettings({ exchangeRate: e, profitPercent: p }));
      toast("Rates saved");
      if (c) refresh(c.packingList._id);
    });
  };

  const toUae = () => {
    if (!c) return;
    if (!sel.length) return toast("Select at least one style", "error");
    confirm(
      <>
        Transfer <b>{sel.length}</b> style(s) to UAE_MAIN STORE?
      </>,
      () =>
        run(async () => {
          await transferStylesToUae(c.packingList._id, sel);
          setSel([]);
          toast("Transferred to UAE_MAIN STORE");
          refresh(c.packingList._id);
        }),
    );
  };

  // Styles already transferred drop off the table; only those still to move are listed.
  const pending = c ? c.styles.filter((s) => !s.moved) : [];
  const movable = pending.map((s) => s._id);
  const movedCount = c ? c.styles.length - pending.length : 0;
  // Expense rec. / pc per row = the card's expense recommendation split evenly across all the list's styles.
  const expenseRecPerStyle = c && c.styles.length ? c.expenseRecommendationAED / c.styles.length : 0;

  return (
    <>
      <PageHeader eyebrow="India → UAE" title="Transit" subtitle="Convert to AED, spread expenses and move to the UAE store" />
      <Card title="Rates" icon="globe">
        <div className="row">
          <Field label="Currency exchange rate (1 AED = ₹)">
            <Input
              type="number"
              min={0.01}
              step="0.01"
              value={ex}
              className={exErr ? "input-error" : ""}
              aria-invalid={!!exErr}
              onChange={(e) => setEx(e.target.value)}
            />
            {exErr && <small className="field-error">{exErr}</small>}
          </Field>
          <Field label="Profit %">
            <Input
              type="number"
              min={0}
              step="0.1"
              value={profit}
              className={profitErr ? "input-error" : ""}
              aria-invalid={!!profitErr}
              onChange={(e) => setProfit(e.target.value)}
            />
            {profitErr && <small className="field-error">{profitErr}</small>}
          </Field>
          <Button icon="check" onClick={saveRates} disabled={busy || !!exErr || !!profitErr}>
            Save rates
          </Button>
        </div>
      </Card>

      {!c ? (
        <Notice tone="warn">No packing list yet. Create one in Packing List first.</Notice>
      ) : (
        <>
          <Card title="Packing list" icon="package">
            <PackingListPicker lists={lists} value={c.packingList._id} onChange={onPick} />
          </Card>
          <StatGrid>
            <StatCard label="Packing ID" value={c.packingList.packingId} icon="package" tone="primary" />
            <StatCard label="Additional expenses (salary + selected)" value={c.additionalExpenses} format={inr} icon="wallet" tone="warning" />
            <StatCard label="Expense recommendation / pc" value={c.expenseRecommendationAED} format={aed} icon="sparkle" tone="info" />
          </StatGrid>
          <Card title={`Styles in ${c.packingList.packingId}`} icon="plane">
            <DataTable
              head={[
                <label key="all" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                  <input
                    type="checkbox"
                    checked={movable.length > 0 && sel.length === movable.length}
                    onChange={(e) => setSel(e.target.checked ? movable : [])}
                  />
                  All
                </label>,
                "Style no",
                "Product",
                "Unit rate INR",
                "Per pc AED",
                "Qty",
                "Expense rec. / pc (AED)",
                "Updated unit rate (AED)",
                `Selling price (AED, +${c.profitPercent}%)`,
              ]}
              empty={c.styles.length ? "All styles have been transferred to UAE_MAIN STORE" : "No styles in this packing list"}
              rowKeys={pending.map((s) => s._id)}
              rows={pending.map((s) => [
                <input
                  key="c"
                  type="checkbox"
                  checked={sel.includes(s._id)}
                  onChange={(e) => setSel(e.target.checked ? [...sel, s._id] : sel.filter((i) => i !== s._id))}
                />,
                <span key="s" className="mono">{s.styleNo}</span>,
                <b key="p">{s.productName}</b>,
                inr(s.unitRateINR),
                aed(s.perPcAED),
                s.qty,
                aed(expenseRecPerStyle),
                <span key="u" className="amount">{aed(s.updatedUnitRateAED)}</span>,
                <span key="sp" className="amount ok">{aed(s.sellingPriceAED)}</span>,
              ])}
            />
            <div className="actions">
              <Button iconRight="arrowRight" onClick={toUae} disabled={busy || !movable.length}>
                Transfer selected to UAE Store
              </Button>
              {movedCount > 0 && (
                <Badge tone="ok">
                  {movedCount} of {c.styles.length} style(s) already in UAE_MAIN STORE
                </Badge>
              )}
            </div>
            <p className="formula">
              <Icon name="info" size={14} />
              Updated unit rate = per pc AED + (additional expenses ÷ exchange rate ÷ total pieces across all styles). Selling price = updated rate + profit %.
            </p>
          </Card>
        </>
      )}
    </>
  );
}
