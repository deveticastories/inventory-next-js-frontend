const EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

// Well-known mailbox providers. A domain that is a near-miss of one of these (gamail.com, gmial.com,
// yaho.com) is almost certainly a typo; exact matches and unrelated company domains pass.
const KNOWN_DOMAINS = [
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.in",
  "yahoo.co.in",
  "ymail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "mail.com",
  "email.com",
  "proton.me",
  "protonmail.com",
  "zoho.com",
  "rediffmail.com",
];

// Common misspellings of ".com" that are not real top-level domains.
const BAD_TLDS = ["con", "cmo", "ocm", "comm", "coom", "vom", "xom"];

const distance = (a: string, b: string) => {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length]!;
};

/** Why an email is unacceptable, or null when it looks fine. Catches bad format and common domain typos. */
export const emailError = (value: string): string | null => {
  const email = value.trim().toLowerCase();
  if (!EMAIL.test(email)) return "Enter a valid email, e.g. name@gmail.com";
  const domain = email.split("@")[1]!;
  if (KNOWN_DOMAINS.includes(domain)) return null;
  const suggestion = KNOWN_DOMAINS.find((d) => distance(domain, d) <= 2);
  if (suggestion) return `Invalid email domain — did you mean ${suggestion}?`;
  const tld = domain.split(".").pop()!;
  if (BAD_TLDS.includes(tld)) {
    return `Invalid email domain ".${tld}" — did you mean ".com"?`;
  }
  return null;
};

// Letters (any script) with single spaces, dots, apostrophes or hyphens between them — no digits or symbols.
const NAME = /^\p{L}+(?:[ .'-]+\p{L}+)*\.?$/u;
/** Characters stripped from name fields as the user types. */
export const NAME_INVALID_CHARS = /[^\p{L} .'-]/gu;

/** Why a name (staff, vendor) is unacceptable, or null when it looks fine. */
export const nameError = (value: string, label: string): string | null => {
  const name = value.trim();
  if (!name) return `${label} is required`;
  if (!NAME.test(name)) return `${label} can only contain letters, spaces, dots, apostrophes and hyphens`;
  return null;
};

export type PhoneCountry = "IN" | "AE";

/** Mobile number rules per supported country. `digits` excludes the dial code and any trunk "0". */
export const PHONE_COUNTRIES: Record<PhoneCountry, { name: string; dial: string; digits: number; pattern: RegExp; rule: string; example: string }> = {
  IN: { name: "India", dial: "+91", digits: 10, pattern: /^[6-9]\d{9}$/, rule: "10 digits starting with 6, 7, 8 or 9", example: "98765 43210" },
  // UAE mobiles start with 5 (50, 52, 54, 55, 56, 58); 9-digit landlines like 4 xxx xxxx are not accepted.
  AE: { name: "United Arab Emirates", dial: "+971", digits: 9, pattern: /^5\d{8}$/, rule: "9 digits starting with 5", example: "50 123 4567" },
};

/** Keeps only digits, drops a leading trunk "0" (e.g. 050… → 50…) and caps the length for the country. */
export const cleanPhone = (value: string, country: PhoneCountry) =>
  value.replace(/\D/g, "").replace(/^0+/, "").slice(0, PHONE_COUNTRIES[country].digits);

/**
 * Reads typed or pasted input into [country, national number]. A leading dial code ("+971 50…", "0091 98…", or the
 * selected country's code before a complete number) picks that country and is dropped; otherwise see cleanPhone.
 */
export const parsePhone = (raw: string, country: PhoneCountry): [PhoneCountry, string] => {
  const intl = /^\s*(\+|00)/.test(raw);
  const d = raw.replace(/\D/g, "").replace(intl ? /^0{0,2}/ : /^$/, "");
  for (const code of Object.keys(PHONE_COUNTRIES) as PhoneCountry[]) {
    const dial = PHONE_COUNTRIES[code].dial.slice(1);
    const fits = intl ? code !== country || d.length > dial.length : code === country && d.length === dial.length + PHONE_COUNTRIES[code].digits;
    if (fits && d.startsWith(dial)) return [code, cleanPhone(d.slice(dial.length), code)];
  }
  return [country, cleanPhone(raw, country)];
};

/** Why a mobile number is unacceptable, or null when it looks fine. Empty is allowed; callers enforce required. */
export const phoneError = (value: string, country: PhoneCountry, label: string): string | null => {
  const phone = value.trim();
  if (!phone) return null;
  const c = PHONE_COUNTRIES[country];
  if (!c.pattern.test(phone)) return `${label} for ${c.name} must be ${c.rule}`;
  return null;
};

/** Full international number (E.164) as sent to the API, e.g. +919876543210. */
export const fullPhone = (value: string, country: PhoneCountry) => (value ? PHONE_COUNTRIES[country].dial + value : "");

/** Whether a stored contact is the same number as the form's. Older records may have been saved without a dial code. */
export const samePhone = (stored: string | undefined, value: string, country: PhoneCountry) => {
  if (!value) return false;
  const d = (stored ?? "").replace(/\D/g, "");
  return d === fullPhone(value, country).slice(1) || d === value;
};

export const BANK_NAME_MAX = 60;
// Letters with spaces and the punctuation real bank names use ("Bank of Baroda", "HDFC Bank Ltd.", "J&K Bank").
const BANK_NAME = /^\p{L}[\p{L} .&'()-]*$/u;
/** Characters stripped from bank-name fields as the user types. */
export const BANK_NAME_INVALID_CHARS = /[^\p{L} .&'()-]/gu;

/** Why a bank name is unacceptable, or null when it looks fine. Empty is allowed; callers enforce required. */
export const bankNameError = (value: string): string | null => {
  const bank = value.trim();
  if (!bank) return null;
  if (bank.length < 3) return "Bank name must be at least 3 characters";
  if (bank.length > BANK_NAME_MAX) return `Bank name can be at most ${BANK_NAME_MAX} characters`;
  if (!BANK_NAME.test(bank)) return "Bank name can only contain letters, spaces and . & ' ( ) -";
  return null;
};

export const ACCOUNT_NO_MIN = 9;
export const ACCOUNT_NO_MAX = 18;

/** Why a bank account number is unacceptable, or null when it looks fine. Empty is allowed; callers enforce required. */
export const accountNoError = (value: string): string | null => {
  const acc = value.trim();
  if (!acc) return null;
  if (!/^\d+$/.test(acc)) return "Account no can only contain digits";
  if (acc.length < ACCOUNT_NO_MIN || acc.length > ACCOUNT_NO_MAX) {
    return `Account no must be ${ACCOUNT_NO_MIN}–${ACCOUNT_NO_MAX} digits`;
  }
  return null;
};

// 4-letter bank code, a literal 0, then a 6-character branch code, e.g. HDFC0001234.
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/** Why an IFSC is unacceptable, or null when it looks fine. Empty is allowed; callers enforce required. */
export const ifscError = (value: string): string | null => {
  const ifsc = value.trim();
  if (!ifsc) return null;
  if (!IFSC.test(ifsc)) return "Enter a valid 11-character IFSC, e.g. HDFC0001234";
  return null;
};

export const PRODUCT_NAME_MAX = 80;
// Product names legitimately carry numbers and sizes ("Kurti XL", "Saree 5.5m", "T-Shirt 2/pack").
const PRODUCT_NAME = /^[\p{L}\p{N}][\p{L}\p{N} .,&'()/+-]*$/u;

/** Tidies product-name input as the user types: drops disallowed symbols, leading spaces and repeated spaces. */
export const cleanProductName = (value: string) =>
  value
    .replace(/[^\p{L}\p{N} .,&'()/+-]/gu, "")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/ {2,}/g, " ");

/** Why a product name is unacceptable, or null when it looks fine. Empty is allowed; callers enforce required. */
export const productNameError = (value: string): string | null => {
  const name = value.trim();
  if (!name) return null;
  if (name.length < 2) return "Product name must be at least 2 characters";
  if (name.length > PRODUCT_NAME_MAX) return `Product name can be at most ${PRODUCT_NAME_MAX} characters`;
  if (!PRODUCT_NAME.test(name)) return "Product name must start with a letter or number and use only letters, numbers, spaces and . , & ' ( ) / + -";
  if (!/\p{L}/u.test(name)) return "Product name must contain at least one letter";
  return null;
};

export const STYLE_NO_MAX = 20;
// Letter/digit groups joined by single hyphens, e.g. ST-201, KRT-24-A.
const STYLE_NO = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

/** Tidies style-no input as the user types: uppercase, letters/digits/hyphens only, no leading or doubled hyphens. */
export const cleanStyleNo = (value: string) =>
  value
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .replace(/^-+/, "")
    .replace(/-{2,}/g, "-")
    .slice(0, STYLE_NO_MAX);

/** Why a style no is unacceptable, or null when it looks fine. Empty is allowed; callers enforce required. */
export const styleNoError = (value: string): string | null => {
  const style = value.trim();
  if (!style) return null;
  if (style.length < 3) return "Style no must be at least 3 characters";
  if (style.length > STYLE_NO_MAX) return `Style no can be at most ${STYLE_NO_MAX} characters`;
  if (!STYLE_NO.test(style)) return "Style no can only contain letters and numbers joined by single hyphens, e.g. ST-201";
  if (!/[A-Z]/.test(style) || !/\d/.test(style)) return "Style no must contain both letters and numbers, e.g. ST-201";
  return null;
};

export const SALARY_MAX = 10_000_000;

/** Why a salary amount is unacceptable, or null when it looks fine. Required: blank and 0 are rejected. */
export const salaryError = (value: string): string | null => {
  const v = value.trim();
  if (!v) return "Salary is required";
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return "Salary must be a number with at most 2 decimals";
  const n = Number(v);
  if (n <= 0) return "Salary must be greater than ₹0";
  if (n > SALARY_MAX) return "Salary looks too large — check the amount";
  return null;
};

export const EXPENSE_TYPE_MAX = 40;
// Letter-only words joined by single spaces, "&" or hyphens, e.g. Freight, Labour, Food & Travel, Courier-Local.
const EXPENSE_TYPE = /^\p{L}+(?:(?: | ?& ?|-)\p{L}+)*$/u;

/** Tidies expense-type input as the user types: drops leading spaces and collapses repeated spaces. */
export const cleanExpenseType = (value: string) => value.replace(/^\s+/, "").replace(/\s{2,}/g, " ");

/** Why an expense type is unacceptable, or null when it looks fine. Empty is allowed; callers enforce required. */
export const expenseTypeError = (value: string): string | null => {
  const type = value.trim();
  if (!type) return null;
  if (type.length > EXPENSE_TYPE_MAX) return `Expense type can be at most ${EXPENSE_TYPE_MAX} characters`;
  if (!EXPENSE_TYPE.test(type)) return "Expense type can only contain letters, spaces, & and -, e.g. Freight, Labour";
  return null;
};

/**
 * Why a money amount typed into a form is unacceptable, or null when it is fine (or still empty —
 * callers require it on save). `max` is the most the field may hold, `fmt` formats it (inr / aed).
 */
export const amountError = (
  raw: string,
  { label, max, fmt, allowZero = false }: { label: string; max?: number; fmt: (n: number) => string; allowZero?: boolean },
): string | null => {
  const v = raw.trim();
  if (!v) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return `Enter a valid ${label.toLowerCase()}, e.g. 1000.00`;
  if (n < 0) return `${label} cannot be negative`;
  if (n === 0 && !allowZero) return `${label} must be greater than 0`;
  if (/\.\d{3,}$/.test(v)) return `${label} can have at most 2 decimals`;
  if (max !== undefined && n > max + 0.005) return `${label} cannot exceed ${fmt(Math.max(0, max))}`;
  return null;
};

/** Why a whole-number quantity is unacceptable, or null when fine (or still empty). */
export const qtyError = (raw: string, { label, min = 1, max }: { label: string; min?: number; max?: number }): string | null => {
  const v = raw.trim();
  if (!v) return null;
  const n = Number(v);
  if (!Number.isInteger(n)) return `${label} must be a whole number`;
  if (n < min) return min === 0 ? `${label} cannot be negative` : `${label} must be at least ${min}`;
  if (max !== undefined && n > max) return `${label} cannot exceed ${max}`;
  return null;
};
