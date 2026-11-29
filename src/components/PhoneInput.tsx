"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { cleanPhone, parsePhone, PHONE_COUNTRIES, type PhoneCountry } from "@/utils/Validation";
import Icon from "./Icon";

// Inline SVG flags: flag emoji don't render on Windows.
const FLAGS: Record<PhoneCountry, ReactNode> = {
  IN: (
    <svg viewBox="0 0 30 20" className="phone-flag" aria-hidden>
      <rect width="30" height="20" fill="#fff" />
      <rect width="30" height="6.67" fill="#FF9933" />
      <rect y="13.33" width="30" height="6.67" fill="#138808" />
      <circle cx="15" cy="10" r="2.6" fill="none" stroke="#000080" strokeWidth="0.8" />
      <circle cx="15" cy="10" r="0.6" fill="#000080" />
    </svg>
  ),
  AE: (
    <svg viewBox="0 0 30 20" className="phone-flag" aria-hidden>
      <rect width="30" height="6.67" fill="#00732F" />
      <rect y="6.67" width="30" height="6.67" fill="#fff" />
      <rect y="13.33" width="30" height="6.67" fill="#000" />
      <rect width="8" height="20" fill="#FF0000" />
    </svg>
  ),
};

const CODES = Object.keys(PHONE_COUNTRIES) as PhoneCountry[];

/** Country-code picker (with flag) joined to a digits-only number input. `value` holds the national number only. */
export default function PhoneInput({
  country,
  value,
  onChange,
  error,
  autoComplete = "tel-national",
}: {
  country: PhoneCountry;
  value: string;
  onChange: (country: PhoneCountry, value: string) => void;
  error?: string | null;
  /** Pass "off" for a secondary number the browser should not fill with the user's own phone. */
  autoComplete?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const c = PHONE_COUNTRIES[country];

  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);

  return (
    <>
      <div className={`phone ${open ? "combo-open" : ""} ${error ? "phone-error" : ""}`} ref={ref}>
        <button
          type="button"
          className="phone-cc"
          aria-label={`Country code: ${c.name} ${c.dial}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          onKeyDown={(e) => {
            // Close only the list; keep a surrounding Modal open.
            if (e.key === "Escape" && open) {
              e.preventDefault();
              e.nativeEvent.stopImmediatePropagation();
              setOpen(false);
            }
          }}
        >
          {FLAGS[country]}
          {c.dial}
          <Icon name="chevronDown" size={14} className="phone-caret" />
        </button>
        <input
          className="input"
          value={value}
          onChange={(e) => onChange(...parsePhone(e.target.value, country))}
          inputMode="numeric"
          autoComplete={autoComplete}
          placeholder={c.example}
          aria-invalid={!!error}
        />
        {open && (
          <div className="combo-list" role="listbox">
            {CODES.map((code) => (
              <div
                key={code}
                role="option"
                aria-selected={code === country}
                className={`combo-opt ${code === country ? "on" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(code, cleanPhone(value, code));
                  setOpen(false);
                }}
              >
                <span className="phone-opt">
                  {FLAGS[code]}
                  {PHONE_COUNTRIES[code].name}
                  <span className="phone-dial">{PHONE_COUNTRIES[code].dial}</span>
                </span>
                {code === country && <Icon name="check" size={14} stroke={2.6} />}
              </div>
            ))}
          </div>
        )}
      </div>
      {error && <small className="field-error">{error}</small>}
    </>
  );
}
