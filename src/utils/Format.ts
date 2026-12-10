export const nf = (n: number) =>
  Number(n || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** Indian rupee amount. */
export const inr = (n: number) => "₹ " + nf(n);

/** UAE dirham amount. */
export const aed = (n: number) => "AED " + nf(n);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** API date-time → local YYYY-MM-DD ("" when missing). */
export const isoDay = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : localDay(d);
};

/** 2026-10-25 (or a full ISO date-time) → 25 Oct 2026. */
export const fmtDate = (iso?: string | null) => {
  const day = isoDay(iso);
  if (!day) return "—";
  const [y, m, d] = day.split("-");
  return `${d} ${MONTHS[+m! - 1] ?? m} ${y}`;
};

export const today = () => localDay(new Date());

/** Newest first by an ISO date field. */
export const byDateDesc = (a?: string | null, b?: string | null) => isoDay(b).localeCompare(isoDay(a));

/** Next running number after the highest existing one, e.g. PK-0003 → PK-0004. */
export const nextCode = (prefix: string, codes: (string | undefined)[]) => {
  const max = codes.reduce((m, c) => {
    const n = c?.startsWith(prefix) ? parseInt(c.slice(prefix.length), 10) : NaN;
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return prefix + String(max + 1).padStart(4, "0");
};

/** Amounts within half a unit count as settled (same tolerance as the backend). */
export const BAL_EPS = 0.5;

export const sum = <T,>(a: T[], f: (x: T) => number) => a.reduce((s, x) => s + f(x), 0);

/** "1 entry" / "2 entries", "1 record" / "3 records". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const num = (v: string | number) => parseFloat(String(v)) || 0;

/** Case-insensitive "contains" across several fields; empty query matches all. */
export const hit = (q: string, ...fields: (string | number)[]) =>
  !q || fields.some((x) => String(x).toLowerCase().includes(q.toLowerCase()));

export const initials = (name?: string | null) =>
  (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

/** 0–999 in words ("" for 0). */
const hundreds = (n: number) => {
  const h = Math.floor(n / 100), r = n % 100;
  const rest = r < 20 ? ONES[r]! : `${TENS[Math.floor(r / 10)]}${r % 10 ? " " + ONES[r % 10] : ""}`;
  return [h ? `${ONES[h]} Hundred` : "", rest].filter(Boolean).join(" ");
};

/** Whole number in words, international scale (thousand / million / billion). */
const wholeWords = (n: number) => {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  for (const [size, name] of [[1e9, "Billion"], [1e6, "Million"], [1e3, "Thousand"], [1, ""]] as const) {
    const chunk = Math.floor(n / size) % 1000;
    if (chunk) parts.push(`${hundreds(chunk)}${name ? " " + name : ""}`);
  }
  return parts.join(" ");
};

/** 1250.5 → "UAE Dirham One Thousand Two Hundred Fifty and Fifty Fils Only" (invoice wording). */
export const aedInWords = (amount: number) => {
  const fils = Math.round(Math.abs(amount) * 100);
  const whole = Math.floor(fils / 100), cents = fils % 100;
  return `UAE Dirham ${wholeWords(whole)}${cents ? ` and ${wholeWords(cents)} Fils` : ""} Only`;
};

/** Whole number in words, Indian scale (thousand / lakh / crore). */
const indianWords = (n: number): string => {
  if (n === 0) return "Zero";
  const crore = Math.floor(n / 1e7);
  const parts = [
    crore ? `${indianWords(crore)} Crore` : "",
    Math.floor(n / 1e5) % 100 ? `${hundreds(Math.floor(n / 1e5) % 100)} Lakh` : "",
    Math.floor(n / 1e3) % 100 ? `${hundreds(Math.floor(n / 1e3) % 100)} Thousand` : "",
    hundreds(n % 1000),
  ];
  return parts.filter(Boolean).join(" ");
};

/** 125000.5 → "Indian Rupees One Lakh Twenty Five Thousand and Fifty Paise Only". */
export const inrInWords = (amount: number) => {
  const paise = Math.round(Math.abs(amount) * 100);
  const whole = Math.floor(paise / 100), rest = paise % 100;
  return `Indian Rupees ${indianWords(whole)}${rest ? ` and ${hundreds(rest)} Paise` : ""} Only`;
};
