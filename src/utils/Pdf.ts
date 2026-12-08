/**
 * Minimal PDF writer (A4, built-in Helvetica fonts, text / lines / tables) so a document can be
 * downloaded as a .pdf file straight away instead of going through the browser's print dialog.
 */

type Rgb = [number, number, number];
type Align = "left" | "right" | "center";

export interface TextOpts {
  size?: number;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  align?: Align;
}

export interface TableOpts {
  /** Column widths as fractions of the table width; equal columns when omitted. */
  widths?: number[];
  /** Table width in points (default: full content width). */
  width?: number;
  /** Columns whose cells are right-aligned (amounts, qty). */
  right?: number[];
  /** Bold first column, for label / value tables. */
  boldFirstCol?: boolean;
  size?: number;
}

// Advance widths (1/1000 em) of printable ASCII 32–126 in the standard Helvetica fonts.
const W_REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278,
  584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
  667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500,
  278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const W_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333,
  584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
  667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556,
  333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];
/** Non-ASCII characters we use, as [WinAnsi byte, width]. */
const WIN_ANSI: Record<string, [number, number]> = { "·": [0xb7, 278], "—": [0x97, 1000], "–": [0x96, 556] };

/** Replaces characters the built-in fonts can't draw. */
const normalize = (s: string) =>
  s
    .replace(/\s/g, " ")
    .replace(/[−‐‑]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/₹/g, "Rs.")
    .replace(/…/g, "...");

const charWidth = (ch: string, bold: boolean) => {
  const c = ch.charCodeAt(0);
  if (c >= 32 && c <= 126) return (bold ? W_BOLD : W_REGULAR)[c - 32]!;
  return WIN_ANSI[ch]?.[1] ?? 556;
};

/** Text → PDF string literal bytes (WinAnsi), with ( ) \ escaped. */
const encode = (s: string) =>
  [...normalize(s)]
    .map((ch) => {
      const c = ch.charCodeAt(0);
      if (ch === "(" || ch === ")" || ch === "\\") return "\\" + ch;
      if (c >= 32 && c <= 126) return ch;
      const win = WIN_ANSI[ch];
      return win ? String.fromCharCode(win[0]) : "?";
    })
    .join("");

const rgb = (hex: string): Rgb => {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
};
const f = (n: number) => (Math.round(n * 100) / 100).toString();
const color = (hex: string, op: "rg" | "RG") => `${rgb(hex).map(f).join(" ")} ${op}`;

const BORDER = "#c9cede";
const HEAD_FILL = "#eef0ff";

export class Pdf {
  readonly width = 595.28;
  readonly height = 841.89;
  readonly margin = 40;
  /** Current top-down position on the page (points from the top edge). */
  y = this.margin;
  private pages: string[] = [];

  constructor() {
    this.addPage();
  }

  get contentWidth() {
    return this.width - this.margin * 2;
  }

  /** Lowest y content may reach (above the page footer). */
  get bottom() {
    return this.height - this.margin - 20; // room for the page footer
  }

  private draw(op: string) {
    this.pages[this.pages.length - 1] += op + "\n";
  }

  addPage() {
    this.pages.push("");
    this.y = this.margin;
  }

  /** Starts a new page when `h` more points wouldn't fit. */
  ensure(h: number) {
    if (this.y + h > this.bottom) this.addPage();
  }

  space(h: number) {
    this.y += h;
  }

  textWidth(s: string, size = 10, bold = false) {
    return ([...normalize(s)].reduce((w, ch) => w + charWidth(ch, bold), 0) * size) / 1000;
  }

  /** Draws one line of text; `y` is the baseline measured from the top of the page. */
  text(s: string, x: number, y: number, { size = 10, bold = false, italic = false, color: c = "#111111", align = "left" }: TextOpts = {}) {
    const w = this.textWidth(s, size, bold);
    const left = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
    this.draw(`BT /${bold ? "F2" : italic ? "F3" : "F1"} ${f(size)} Tf ${color(c, "rg")} ${f(left)} ${f(this.height - y)} Td (${encode(s)}) Tj ET`);
  }

  line(x1: number, y1: number, x2: number, y2: number, c = "#111111", width = 0.75) {
    this.draw(`${color(c, "RG")} ${f(width)} w ${f(x1)} ${f(this.height - y1)} m ${f(x2)} ${f(this.height - y2)} l S`);
  }

  rect(x: number, y: number, w: number, h: number, { fill, stroke }: { fill?: string; stroke?: string }) {
    const box = `${f(x)} ${f(this.height - y - h)} ${f(w)} ${f(h)} re`;
    if (fill) this.draw(`${color(fill, "rg")} ${box} f`);
    if (stroke) this.draw(`${color(stroke, "RG")} 0.6 w ${box} S`);
  }

  /** Splits text into lines that fit `width`; long words are broken by character. */
  wrap(s: string, width: number, size = 10, bold = false) {
    const lines: string[] = [];
    for (const para of normalize(s).split("\n")) {
      let cur = "";
      for (const word of para.split(" ")) {
        const next = cur ? `${cur} ${word}` : word;
        if (this.textWidth(next, size, bold) <= width) {
          cur = next;
          continue;
        }
        if (cur) lines.push(cur);
        cur = "";
        for (const ch of word) {
          if (this.textWidth(cur + ch, size, bold) > width && cur) {
            lines.push(cur);
            cur = "";
          }
          cur += ch;
        }
      }
      lines.push(cur);
    }
    return lines;
  }

  /** Wrapped text block at the current position, moving the cursor below it. */
  paragraph(s: string, opts: TextOpts & { width?: number; gap?: number } = {}) {
    const size = opts.size ?? 10;
    const lh = size * 1.35;
    for (const l of this.wrap(s, opts.width ?? this.contentWidth, size, opts.bold)) {
      this.ensure(lh);
      this.y += lh;
      this.text(l, this.margin, this.y - lh * 0.25, opts);
    }
    this.y += opts.gap ?? 0;
  }

  /** Bordered table at the current position; breaks across pages and repeats the header row. */
  table(head: string[], rows: (string | number)[][], opts: TableOpts = {}) {
    const size = opts.size ?? 9.5;
    const pad = 5;
    const lh = size * 1.3;
    const width = opts.width ?? this.contentWidth;
    const cols = head.length || rows[0]?.length || 1;
    const fr = opts.widths ?? Array<number>(cols).fill(1 / cols);
    const ws = fr.map((x) => x * width);
    const xs = ws.map((_, i) => this.margin + ws.slice(0, i).reduce((a, b) => a + b, 0));

    const row = (cells: (string | number)[], header: boolean) => {
      const wrapped = cells.map((c, i) => this.wrap(String(c ?? ""), ws[i]! - pad * 2, size, header || (opts.boldFirstCol && i === 0)));
      const h = Math.max(...wrapped.map((l) => l.length)) * lh + pad * 2;
      if (this.y + h > this.bottom) {
        this.addPage();
        if (!header && head.length) row(head, true);
      }
      wrapped.forEach((lines, i) => {
        this.rect(xs[i]!, this.y, ws[i]!, h, { fill: header || (opts.boldFirstCol && i === 0) ? HEAD_FILL : undefined, stroke: BORDER });
        const right = !header && opts.right?.includes(i);
        lines.forEach((l, k) =>
          this.text(l, right ? xs[i]! + ws[i]! - pad : xs[i]! + pad, this.y + pad + lh * (k + 1) - lh * 0.28, {
            size,
            bold: header || (opts.boldFirstCol && i === 0),
            align: right ? "right" : "left",
          }),
        );
      });
      this.y += h;
    };

    if (head.length) row(head, true);
    rows.forEach((r) => row(r, false));
  }

  /** The finished PDF file, with "Page x of n" footers when it runs past one page. */
  build() {
    const total = this.pages.length;
    const pages = this.pages.map((p, i) =>
      total === 1
        ? p
        : p +
        `BT /F1 8 Tf ${color("#777777", "rg")} ${f(this.width - this.margin - this.textWidth(`Page ${i + 1} of ${total}`, 8))} ${f(this.margin - 14)} Td (Page ${i + 1} of ${total}) Tj ET\n`,
    );

    const objs: string[] = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "", // pages tree, filled in below
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>",
    ];
    const kids: number[] = [];
    for (const content of pages) {
      objs.push(`<< /Length ${content.length} >>\nstream\n${content}endstream`);
      const contentNo = objs.length;
      objs.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(this.width)} ${f(this.height)}] ` +
          `/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentNo} 0 R >>`,
      );
      kids.push(objs.length);
    }
    objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;

    // Every character is a single byte (WinAnsi), so string length == byte offset.
    let out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
    const offsets = objs.map((body, i) => {
      const at = out.length;
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
      return at;
    });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

    return Uint8Array.from(out, (c) => c.charCodeAt(0));
  }

  /** Downloads the PDF straight to the browser's downloads (no preview or print dialog). */
  save(filename: string) {
    const url = URL.createObjectURL(new Blob([this.build()], { type: "application/pdf" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
