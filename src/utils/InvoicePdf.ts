import { COMPANY } from "@/constants/Company";
import { aedInWords, nf } from "./Format";
import { Pdf } from "./Pdf";

/**
 * Boxed invoice layout used for every invoice download (sales invoice, return credit note):
 * seller + buyer on the left, reference grid on the right, goods table, amount in words,
 * totals, declaration and signature row — the same format as the company's supplier tax invoices.
 */

export interface InvoiceLine {
  description: string;
  /** Small italic line under the description, e.g. the style no. */
  note?: string;
  qty: number;
  rate: number;
  amount: number;
}

export interface InvoicePdfData {
  title: string;
  /** `label` heads the party box (default "Buyer"). */
  buyer: { label?: string; name: string; lines: string[]; fields: [string, string][] };
  /** Reference boxes on the right, filled two per row: [label, value]. */
  refs: [string, string][];
  items: InvoiceLine[];
  /** Rows above the grand total (right box). */
  before?: [string, string][];
  totalLabel: string;
  total: number;
  /** Rows under the grand total (payments, balances). */
  after?: [string, string][];
  /** Labels of `after` rows to draw emphasised (bold, in a shaded box), e.g. ["Balance due"]. */
  highlight?: string[];
  wordsLabel: string;
  /** Extra [label, text] blocks under the amount in words, e.g. remarks. */
  notes?: [string, string][];
  declaration: string;
  /** Used in the "This is a Computer Generated …" line (default "Invoice"). */
  docName?: string;
}

export const L = 36;
export const R = 559;
export const W = R - L;
export const MID = L + Math.round(W * 0.48);
const REF_MID = MID + (R - MID) / 2;
export const PAD = 4;

// Goods table columns: Sl | Description | Quantity | Rate | per | Amount
const COLS = [24, 0, 74, 62, 30, 84];
COLS[1] = W - COLS.reduce((a, b) => a + b, 0);
const COL_X = COLS.map((_, i) => L + COLS.slice(0, i).reduce((a, b) => a + b, 0));
const colRight = (i: number) => COL_X[i]! + COLS[i]! - PAD;

/**
 * Totals-box row drawn emphasised: bold text in a grey shaded, bordered band across the right
 * half, so key amounts (paid, balance) read at a glance and survive black-and-white printing.
 * `y` is the previous row's baseline; returns the baseline to continue from.
 */
export function highlightRow(pdf: Pdf, label: string, value: string, y: number) {
  const top = y + 5;
  const h = 20;
  pdf.rect(MID + 2, top, R - MID - 4, h, { fill: "#EDEDED", stroke: "#111111" });
  pdf.text(label, MID + PAD + 2, top + 14, { size: 10.5, bold: true });
  pdf.text(value, R - PAD - 2, top + 14, { size: 10.5, bold: true, align: "right" });
  return top + h + 1;
}

export const pcs = (n: number) => `${n.toLocaleString("en-IN")} Pcs`;

/** Top line of every page after the first, so loose pages can be matched up. */
const continuedHead = (pdf: Pdf, d: InvoicePdfData) => {
  pdf.text(`${d.title} ${d.refs[0]?.[1] ?? ""} (continued)`, L, pdf.margin - 8, { size: 8.5, bold: true });
};

/** Seller + buyer block in the left half of the header; returns its height. */
export function partyBlock(pdf: Pdf, d: Pick<InvoicePdfData, "buyer">, top: number) {
  const w = MID - L - PAD * 2;
  let y = top;
  const put = (s: string, size: number, bold = false, x = L + PAD) => {
    for (const l of pdf.wrap(s, w - (x - L - PAD), size, bold)) {
      y += size + 3;
      pdf.text(l, x, y, { size, bold });
    }
  };
  put(COMPANY.name, 9.5, true);
  COMPANY.address.forEach((a) => put(a, 8));
  put(`Emirate : ${COMPANY.emirate}`, 8);
  put(`TRN : ${COMPANY.trn}`, 8);
  y += 4;
  pdf.line(L, y, MID, y, "#111111", 0.5);
  put(d.buyer.label ?? "Buyer", 7.5);
  put(d.buyer.name, 9.5, true);
  d.buyer.lines.forEach((l) => put(l, 8));
  for (const [k, v] of d.buyer.fields) {
    y += 11;
    pdf.text(k, L + PAD, y, { size: 8 });
    const lines = pdf.wrap(`: ${v}`, w - 66, 8);
    lines.forEach((l, i) => pdf.text(l, L + PAD + 66, y + i * 11, { size: 8 }));
    y += (lines.length - 1) * 11;
  }
  return y - top + 6;
}

/** Reference grid in the right half of the header; returns its height. */
export function refGrid(pdf: Pdf, refs: [string, string][], top: number) {
  const rowH = 27;
  for (let i = 0; i < refs.length; i++) {
    const [label, value] = refs[i]!;
    const x = i % 2 ? REF_MID : MID;
    const y = top + Math.floor(i / 2) * rowH;
    const w = (R - MID) / 2 - PAD * 2;
    pdf.text(label, x + PAD, y + 10, { size: 7.5 });
    pdf.text(pdf.wrap(value || "", w, 8.5, true)[0] ?? "", x + PAD, y + 21, { size: 8.5, bold: true });
  }
  const rows = Math.ceil(refs.length / 2);
  for (let r = 1; r <= rows; r++) pdf.line(MID, top + r * rowH, R, top + r * rowH, "#111111", 0.5);
  if (rows) pdf.line(REF_MID, top, REF_MID, top + rows * rowH, "#111111", 0.5);
  return rows * rowH;
}

function tableHead(pdf: Pdf, top: number) {
  const h = 26;
  pdf.rect(L, top, W, h, { stroke: "#111111" });
  const heads: [string, string][] = [["Sl", "No."], ["Description of Goods", ""], ["Quantity", ""], ["Rate", ""], ["per", ""], ["Amount", "(AED)"]];
  heads.forEach(([a, b], i) => {
    const cx = COL_X[i]! + COLS[i]! / 2;
    if (i === 0) {
      pdf.text(a, COL_X[0]! + 3, top + 10, { size: 8 });
      pdf.text(b, COL_X[0]! + 3, top + 21, { size: 8 });
    } else {
      pdf.text(a, cx, top + 11, { size: 8, align: "center" });
      if (b) pdf.text(b, cx, top + 21, { size: 7.5, align: "center" });
    }
  });
  return h;
}

/** Closes a goods-table segment: outer box and column rules from `top` to `bottom`. */
function tableFrame(pdf: Pdf, top: number, bottom: number) {
  pdf.rect(L, top, W, bottom - top, { stroke: "#111111" });
  for (let i = 1; i < COLS.length; i++) pdf.line(COL_X[i]!, top, COL_X[i]!, bottom, "#111111", 0.5);
}

export function invoicePdf(d: InvoicePdfData) {
  const pdf = new Pdf();
  let y = pdf.margin - 4;

  pdf.text(d.title, (L + R) / 2, y + 12, { size: 13, bold: true, align: "center" });
  y += 18;

  // Header box
  const headTop = y;
  const leftH = partyBlock(pdf, d, headTop);
  const rightH = refGrid(pdf, d.refs, headTop);
  const headH = Math.max(leftH, rightH + 30, 140);
  pdf.rect(L, headTop, W, headH, { stroke: "#111111" });
  pdf.line(MID, headTop, MID, headTop + headH, "#111111", 0.5);
  y = headTop + headH;

  // Goods table (breaks across pages, repeating the head)
  y += tableHead(pdf, y);
  let bodyTop = y;
  y += 4;
  const footerH = 250; // words / totals / declaration + signature row
  d.items.forEach((it, n) => {
    const desc = pdf.wrap(it.description, COLS[1]! - PAD * 2, 9, true);
    const h = desc.length * 12 + (it.note ? 11 : 0) + 3;
    if (y + h > pdf.bottom) {
      tableFrame(pdf, bodyTop, y + 2);
      pdf.text("continued...", R, y + 14, { size: 8, italic: true, align: "right" });
      pdf.addPage();
      continuedHead(pdf, d);
      y = pdf.margin;
      y += tableHead(pdf, y);
      bodyTop = y;
      y += 4;
    }
    const base = y + 10;
    pdf.text(String(n + 1), colRight(0), base, { size: 9, align: "right" });
    desc.forEach((l, k) => pdf.text(l, COL_X[1]! + PAD, base + k * 12, { size: 9, bold: true }));
    if (it.note) pdf.text(it.note, COL_X[1]! + PAD + 10, base + desc.length * 12 - 1, { size: 8, italic: true });
    pdf.text(pcs(it.qty), colRight(2), base, { size: 8.5, bold: true, align: "right" });
    pdf.text(nf(it.rate), colRight(3), base, { size: 9, align: "right" });
    pdf.text("Pcs", COL_X[4]! + PAD, base, { size: 7.5 });
    pdf.text(nf(it.amount), colRight(5), base, { size: 9, bold: true, align: "right" });
    y += h;
  });
  // Leave the goods area some height like a printed invoice, then close it.
  y = Math.max(y + 6, bodyTop + 120);
  if (y + footerH > pdf.bottom) {
    tableFrame(pdf, bodyTop, y);
    pdf.addPage();
    continuedHead(pdf, d);
    y = pdf.margin;
    bodyTop = y;
  } else tableFrame(pdf, bodyTop, y);

  // Amount in words + totals box
  const boxTop = y;
  const leftW = MID - L - PAD * 2;
  let ly = boxTop;
  const left = (s: string, size: number, bold = false) => {
    for (const l of pdf.wrap(s, leftW, size, bold)) {
      ly += size + 3;
      pdf.text(l, L + PAD, ly, { size, bold });
    }
  };
  left(d.wordsLabel, 7.5);
  left(`${aedInWords(d.total)} (AED ${nf(d.total)})`, 8.5, true);
  for (const [k, v] of d.notes ?? []) {
    ly += 4;
    left(k, 7.5);
    left(v, 8.5, true);
  }

  let ry = boxTop;
  const rx = MID + PAD;
  const row = (k: string, v: string) => {
    ry += 12;
    pdf.text(k, rx, ry, { size: 8.5 });
    pdf.text(v, R - PAD, ry, { size: 8.5, align: "right" });
  };
  (d.before ?? []).forEach(([k, v]) => row(k, v));
  ry += 4;
  pdf.line(MID, ry, R, ry, "#111111", 0.5);
  ry += 17;
  pdf.text(d.totalLabel, rx, ry, { size: 12.5, bold: true });
  pdf.text(nf(d.total), R - PAD, ry, { size: 12.5, bold: true, align: "right" });
  ry += 5;
  pdf.line(MID, ry, R, ry, "#111111", 0.5);
  (d.after ?? []).forEach(([k, v]) => {
    if (!d.highlight?.includes(k)) return row(k, v);
    ry = highlightRow(pdf, k, v, ry);
  });
  ry += 12;
  pdf.text("E. & O.E", R - PAD, ry, { size: 8, italic: true, align: "right" });

  const decl = pdf.wrap(d.declaration, leftW, 7.5);
  const declH = 12 + decl.length * 10;
  const boxH = Math.max(ly - boxTop + declH + 24, ry - boxTop + 8, 150);
  pdf.rect(L, boxTop, W, boxH, { stroke: "#111111" });
  pdf.line(MID, boxTop, MID, boxTop + boxH, "#111111", 0.5);
  let dy = boxTop + boxH - declH;
  pdf.text("Declaration", L + PAD, dy + 8, { size: 7.5 });
  pdf.line(L + PAD, dy + 10, L + PAD + pdf.textWidth("Declaration", 7.5) + 6, dy + 10, "#111111", 0.5);
  decl.forEach((l) => {
    dy += 10;
    pdf.text(l, L + PAD, dy + 8, { size: 7.5 });
  });

  // Signature row
  const sigTop = boxTop + boxH;
  const sigH = 48;
  pdf.rect(L, sigTop, W, sigH, { stroke: "#111111" });
  pdf.line(MID, sigTop, MID, sigTop + sigH, "#111111", 0.5);
  pdf.text("Customer's Seal and Signature", L + PAD, sigTop + 12, { size: 8 });
  pdf.text(`for ${COMPANY.name}`, R - PAD - 6, sigTop + 13, { size: 8, bold: true, align: "right" });
  pdf.text("Authorised Signatory", R - PAD, sigTop + sigH - 6, { size: 7.5, align: "right" });

  pdf.text(`This is a Computer Generated ${d.docName ?? "Invoice"}`, (L + R) / 2, sigTop + sigH + 16, { size: 8, align: "center" });
  return pdf;
}
