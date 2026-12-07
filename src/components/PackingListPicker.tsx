"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PackingList } from "@/types";
import { fmtDate } from "@/utils/Format";
import Badge from "./Badge";
import Icon from "./Icon";

type Filter = "pending" | "done" | "all";

const isDone = (pk: PackingList) => pk.packingListStatus === "Completed";

/** Pieces moved / total across every style of the list. */
const progress = (pk: PackingList) => {
  const total = pk.styles.reduce((t, s) => t + s.qty, 0);
  const moved = pk.styles.filter((s) => s.moved).reduce((t, s) => t + s.qty, 0);
  return { total, moved, left: total - moved, pct: total ? Math.round((moved / total) * 100) : 0 };
};

/** Words a list can be found by: its id, date and the styles / products in it. */
const haystack = (pk: PackingList) =>
  [pk.packingId, fmtDate(pk.packingDate), pk.packingListStatus, ...pk.styles.flatMap((s) => [s.styleNo, s.productName])]
    .join(" ")
    .toLowerCase();

function StatusBadge({ pk }: { pk: PackingList }) {
  const p = progress(pk);
  return isDone(pk) ? <Badge tone="ok">Completed</Badge> : <Badge tone="warn">{p.left} pcs to move</Badge>;
}

/** Searchable packing list picker for Transit. `lists` come newest first. */
export default function PackingListPicker({
  lists,
  value,
  onChange,
}: {
  lists: PackingList[];
  value: string;
  onChange: (id: string) => void;
}) {
  const selected = lists.find((pk) => pk._id === value);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("pending");
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(
    () => ({ pending: lists.filter((pk) => !isDone(pk)).length, done: lists.filter(isDone).length, all: lists.length }),
    [lists],
  );

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = lists.filter(
      (pk) => (filter === "all" || (filter === "done") === isDone(pk)) && (!q || haystack(pk).includes(q)),
    );
    // Pending lists are worked through oldest first; the rest read newest first.
    return filter === "pending" ? matches.toReversed() : matches;
  }, [lists, query, filter]);

  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);

  // Keep the keyboard-highlighted row in view.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const show = () => {
    const f: Filter = selected && isDone(selected) ? "all" : "pending";
    setFilter(f);
    setQuery("");
    setActive(0);
    setOpen(true);
  };

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, shown.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && shown[active]) {
      e.preventDefault();
      pick(shown[active]._id);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  };

  const tabs: { key: Filter; label: string }[] = [
    { key: "pending", label: "To move" },
    { key: "done", label: "Completed" },
    { key: "all", label: "All" },
  ];

  return (
    <div className={`plp ${open ? "plp-open" : ""}`} ref={ref}>
      <button type="button" className="plp-trigger" aria-haspopup="listbox" aria-expanded={open} onClick={() => (open ? setOpen(false) : show())}>
        <span className="plp-icon">
          <Icon name="package" size={18} />
        </span>
        {selected ? (
          <span className="plp-main">
            <b className="mono">{selected.packingId}</b>
            <small>
              {fmtDate(selected.packingDate)} · {selected.styles.length} style{selected.styles.length === 1 ? "" : "s"} · {progress(selected).total} pcs
            </small>
          </span>
        ) : (
          <span className="plp-main plp-placeholder">Select a packing list…</span>
        )}
        {selected && <StatusBadge pk={selected} />}
        <Icon name="chevronDown" size={16} className="plp-caret" />
      </button>

      {open && (
        <div className="plp-panel" onKeyDown={onKey}>
          <div className="plp-search">
            <Icon name="search" size={15} />
            <input
              autoFocus
              autoComplete="off"
              placeholder="Search packing ID, date, style or product…"
              value={query}
              role="combobox"
              aria-expanded
              aria-controls="plp-list"
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
            />
            {query && (
              <button type="button" aria-label="Clear search" onClick={() => setQuery("")}>
                <Icon name="x" size={14} />
              </button>
            )}
          </div>

          <div className="plp-tabs" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={filter === t.key}
                className={filter === t.key ? "on" : ""}
                onClick={() => {
                  setFilter(t.key);
                  setActive(0);
                }}
              >
                {t.label}
                <span>{counts[t.key]}</span>
              </button>
            ))}
          </div>

          <div className="plp-list" id="plp-list" role="listbox" ref={listRef}>
            {shown.length ? (
              shown.map((pk, i) => {
                const p = progress(pk);
                const on = pk._id === value;
                return (
                  <div
                    key={pk._id}
                    data-i={i}
                    role="option"
                    aria-selected={on}
                    className={`plp-opt ${on ? "on" : ""} ${i === active ? "active" : ""}`}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(pk._id);
                    }}
                  >
                    <span className={`plp-dot ${isDone(pk) ? "done" : ""}`}>
                      <Icon name={isDone(pk) ? "check" : "plane"} size={14} stroke={2.2} />
                    </span>
                    <span className="plp-opt-main">
                      <span className="plp-opt-top">
                        <b className="mono">{pk.packingId}</b>
                        <small>{fmtDate(pk.packingDate)}</small>
                      </span>
                      <span className="plp-bar" aria-hidden>
                        <i style={{ width: `${p.pct}%` }} />
                      </span>
                      <small>
                        {pk.styles.length} style{pk.styles.length === 1 ? "" : "s"} · {p.moved}/{p.total} pcs moved
                      </small>
                    </span>
                    <StatusBadge pk={pk} />
                    {on && <Icon name="check" size={15} stroke={2.6} className="plp-check" />}
                  </div>
                );
              })
            ) : (
              <div className="plp-empty">
                <Icon name="search" size={18} />
                No packing lists match “{query}”
              </div>
            )}
          </div>

          <div className="plp-foot">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> navigate · <kbd>Enter</kbd> select · <kbd>Esc</kbd> close
            </span>
            {filter === "pending" && <span>Oldest first</span>}
          </div>
        </div>
      )}
    </div>
  );
}
