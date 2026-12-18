import { COMPANY } from "@/constants/Company";
import { nf } from "./Format";
import { highlightRow, L, MID, PAD, partyBlock, R, refGrid, W } from "./InvoicePdf";
import { Pdf } from "./Pdf";

/**
 * Boxed statement / voucher layout matching the invoice downloads: title, company + party
 * header with a reference grid, a ruled table, amount in words + totals, declaration and
 * signature row. Used for vendor payment history and customer statements.
 */

export interface StatementColumn {
  /** Two-line header: label and a small second line (unit, sign). */
  head: [string, string];
  /** Width in points; 0 takes the remaining width (one column only). */
  width: number;
  right?: boolean;
  /** Bold first line in each cell. */
  bold?: boolean;
}

export interface StatementPdfData {
  title: string;
  /** Used in the "This is a Computer Generated …" line. */
  docName: string;
  party: { label: string; name: string; lines: string[]; fields: [string, string][] };
  refs: [string, string][];
  /** Columns after the automatic "Sl No." column. */
  columns: StatementColumn[];
  /** A cell with several lines draws the first normally and the rest small and italic underneath. */
  rows: (string | string[])[][];
  /** Rows above the bold total (right box). */
  before: [string, string][];
  totalLabel: string;
  total: number;
  /** Rows under the bold total. */
  after: [string, string][];
  /** Labels of `before` / `after` rows to draw emphasised (bold, in a shaded box), e.g. ["Paid at billing"]. */
  highlight?: string[];
  /** Draws the bold total itself in a shaded box (e.g. a statement's balance due). */
  highlightTotal?: boolean;
  words: string;
  currencyNote: string;
  declaration: string;
  /** Left signature box, e.g. "Vendor's Seal and Signature". */
  signatureLabel: string;
}

const LINE = "#111111";
const SL = 22;

export function statementPdf(d: StatementPdfData) {
  const pdf = new Pdf();
  const widths = [SL, ...d.columns.map((c) => c.width)];
  const flex = widths.indexOf(0);
  if (flex >= 0) widths[flex] = W - widths.reduce((a, b) => a + b, 0);
  const xs = widths.map((_, i) => L + widths.slice(0, i).reduce((a, b) => a + b, 0));
  const heads: [string, string][] = [["Sl", "No."], ...d.columns.map((c) => c.head)];
  const continued = () => pdf.text(`${d.title} - ${d.party.name} (continued)`, L, pdf.margin - 8, { size: 8.5, bold: true });

  const tableHead = (top: number) => {
    const h = 26;
    pdf.rect(L, top, W, h, { stroke: LINE });
    heads.forEach(([a, b], i) => {
      if (i === 0) {
        pdf.text(a, xs[0]! + 3, top + 10, { size: 8 });
        pdf.text(b, xs[0]! + 3, top + 21, { size: 8 });
        return;
      }
      const cx = xs[i]! + widths[i]! / 2;
      pdf.text(a, cx, top + (b ? 11 : 16), { size: 8, align: "center" });
      if (b) pdf.text(b, cx, top + 21, { size: 7.5, align: "center" });
    });
    return h;
  };
  const tableFrame = (top: number, bottom: number) => {
    pdf.rect(L, top, W, bottom - top, { stroke: LINE });
    for (let i = 1; i < widths.length; i++) pdf.line(xs[i]!, top, xs[i]!, bottom, LINE, 0.5);
  };

  let y = pdf.margin - 4;
  pdf.text(d.title, (L + R) / 2, y + 12, { size: 13, bold: true, align: "center" });
  y += 18;

  // Header box: company + party on the left, reference grid on the right
  const headTop = y;
  const leftH = partyBlock(pdf, { buyer: d.party }, headTop);
  const rightH = refGrid(pdf, d.refs, headTop);
  const headH = Math.max(leftH, rightH + 30, 140);
  pdf.rect(L, headTop, W, headH, { stroke: LINE });
  pdf.line(MID, headTop, MID, headTop + headH, LINE, 0.5);
  y = headTop + headH;

  // Table (breaks across pages, repeating the head)
  y += tableHead(y);
  let bodyTop = y;
  y += 4;
  d.rows.forEach((cells, n) => {
    const all = [String(n + 1), ...cells].map((c, i) => {
      const [first = "", ...rest] = typeof c === "string" ? [c] : c;
      // Every line has to fit its column; long text is cut rather than overflowing.
      const fit = (s: string, size: number, bold = false) => pdf.wrap(s, widths[i]! - PAD * 2, size, bold)[0] ?? "";
      const bold = i > 0 && !!d.columns[i - 1]!.bold;
      return [fit(first, 8.5, bold), ...rest.map((s) => fit(s, 7.5))];
    });
    const h = 5 + 11 * Math.max(...all.map((l) => l.length));
    if (y + h > pdf.bottom) {
      tableFrame(bodyTop, y + 2);
      pdf.text("continued...", R, y + 14, { size: 8, italic: true, align: "right" });
      pdf.addPage();
      continued();
      y = pdf.margin;
      y += tableHead(y);
      bodyTop = y;
      y += 4;
    }
    all.forEach((lines, i) => {
      const col = i > 0 ? d.columns[i - 1]! : { right: true, bold: false };
      const x = col.right ? xs[i]! + widths[i]! - PAD : xs[i]! + PAD;
      const align = col.right ? "right" : "left";
      lines.forEach((l, k) =>
        pdf.text(l, x, y + 10 + k * 11, k ? { size: 7.5, italic: true, align } : { size: 8.5, bold: !!col.bold, align }),
      );
    });
    y += h;
  });
  y = Math.max(y + 6, bodyTop + (d.rows.length === 1 ? 60 : 120));
  if (y + 220 > pdf.bottom) {
    tableFrame(bodyTop, y);
    pdf.addPage();
    continued();
    y = pdf.margin;
  } else tableFrame(bodyTop, y);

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
  left(`${d.totalLabel} (in words)`, 7.5);
  left(d.words, 8.5, true);
  ly += 4;
  left(d.currencyNote, 7.5);

  let ry = boxTop;
  const rx = MID + PAD;
  const row = (k: string, v: string) => {
    if (d.highlight?.includes(k)) {
      ry = highlightRow(pdf, k, v, ry);
      return;
    }
    ry += 12;
    pdf.text(k, rx, ry, { size: 8.5 });
    pdf.text(v, R - PAD, ry, { size: 8.5, align: "right" });
  };
  d.before.forEach(([k, v]) => row(k, v));
  ry += 4;
  if (d.before.length) pdf.line(MID, ry, R, ry, LINE, 0.5);
  ry += 17;
  if (d.highlightTotal) pdf.rect(MID + 2, ry - 14, R - MID - 4, 20, { fill: "#EDEDED", stroke: LINE });
  pdf.text(d.totalLabel, rx, ry, { size: 12.5, bold: true });
  pdf.text(nf(d.total), R - PAD, ry, { size: 12.5, bold: true, align: "right" });
  ry += 5;
  pdf.line(MID, ry, R, ry, LINE, 0.5);
  d.after.forEach(([k, v]) => row(k, v));
  ry += 12;
  pdf.text("E. & O.E", R - PAD, ry, { size: 8, italic: true, align: "right" });

  const decl = pdf.wrap(d.declaration, leftW, 7.5);
  const declH = 12 + decl.length * 10;
  const boxH = Math.max(ly - boxTop + declH + 24, ry - boxTop + 8, 110);
  pdf.rect(L, boxTop, W, boxH, { stroke: LINE });
  pdf.line(MID, boxTop, MID, boxTop + boxH, LINE, 0.5);
  let dy = boxTop + boxH - declH;
  pdf.text("Declaration", L + PAD, dy + 8, { size: 7.5 });
  pdf.line(L + PAD, dy + 10, L + PAD + pdf.textWidth("Declaration", 7.5) + 6, dy + 10, LINE, 0.5);
  decl.forEach((l) => {
    dy += 10;
    pdf.text(l, L + PAD, dy + 8, { size: 7.5 });
  });

  // Signature row
  const sigTop = boxTop + boxH;
  const sigH = 48;
  pdf.rect(L, sigTop, W, sigH, { stroke: LINE });
  pdf.line(MID, sigTop, MID, sigTop + sigH, LINE, 0.5);
  pdf.text(d.signatureLabel, L + PAD, sigTop + 12, { size: 8 });
  pdf.text(`for ${COMPANY.name}`, R - PAD - 6, sigTop + 13, { size: 8, bold: true, align: "right" });
  pdf.text("Authorised Signatory", R - PAD, sigTop + sigH - 6, { size: 7.5, align: "right" });

  pdf.text(`This is a Computer Generated ${d.docName}`, (L + R) / 2, sigTop + sigH + 16, { size: 8, align: "center" });
  return pdf;
}
