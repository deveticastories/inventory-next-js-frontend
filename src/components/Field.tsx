"use client";

import { useState, type CSSProperties, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import Icon from "./Icon";

export function Field({
  label,
  children,
  style,
  hint,
  error,
  required,
}: {
  label: string;
  children: ReactNode;
  style?: CSSProperties;
  hint?: string;
  /** Inline validation message; turns the field red and replaces the hint. */
  error?: string | null;
  /** Shows the mandatory marker; pair the form with <RequiredLegend />. */
  required?: boolean;
}) {
  return (
    <div className={`field ${error ? "field-invalid" : ""}`} style={style}>
      <label>
        {label}
        {required && (
          <span className="req" aria-hidden>
            {" "}*
          </span>
        )}
      </label>
      {children}
      {error ? <small className="field-error">{error}</small> : hint && <small className="field-hint">{hint}</small>}
    </div>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`input ${props.className ?? ""}`} />;
}

export function Select({ options, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { options: (string | { value: string; label: string })[] }) {
  return (
    <div className="select-wrap">
      <select {...props} className={`input ${props.className ?? ""}`}>
        {options.map((o) =>
          typeof o === "string" ? (
            <option key={o} value={o}>
              {o}
            </option>
          ) : (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ),
        )}
      </select>
      <Icon name="chevronDown" size={16} className="select-caret" />
    </div>
  );
}

/** Explains the mandatory marker; place it once in any form that uses <Field required>. */
export function RequiredLegend() {
  return (
    <small className="req-legend">
      <span className="req">*</span> indicates required field
    </small>
  );
}

/** Read-only value shown in a form grid (auto-filled data). */
export function Value({ children, strong, tone }: { children: ReactNode; strong?: boolean; tone?: "danger" | "success" }) {
  return <div className={`value ${strong ? "value-strong" : ""} ${tone ? "value-" + tone : ""}`}>{children}</div>;
}

export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <Input {...props} type={show ? "text" : "password"} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}>
        <Icon name={show ? "eyeOff" : "eye"} size={16} />
      </button>
    </div>
  );
}
