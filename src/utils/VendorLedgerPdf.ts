import type { Vendor, VendorLedgerEntry } from "@/types";
import { fmtDate, inrInWords, nf, sum, today } from "./Format";
import { statementPdf } from "./StatementPdf";

/** Vendor payment history: one entry → payment voucher / payable note, several → statement of account. */
export function vendorLedgerPdf(v: Vendor, entries: VendorLedgerEntry[], period: string) {
  const one = entries.length === 1 ? entries[0]! : null;
  const last = entries[entries.length - 1];
  const voucher = !!one && !!(one.paid || one.discount);
  const closing = last?.runningOutstanding ?? 0;
  const amt = (n?: number) => (n ? nf(n) : "");
  const total = one ? one.paid || one.payable : closing;
  const totalLabel = one ? (one.paid ? "Amount Paid" : "Amount Payable") : "Closing Outstanding";

  return statementPdf({
    title: one ? (voucher ? "PAYMENT VOUCHER" : "PAYABLE NOTE") : "STATEMENT OF ACCOUNT",
    docName: one ? (voucher ? "Voucher" : "Note") : "Statement",
    party: {
      label: "Vendor",
      name: v.vendorName,
      lines: [],
      fields: [
        ["Contact", v.contactNo || "—"],
        ["Bank", v.bankName || "—"],
        ["A/c No", v.accountNo || "—"],
        ["IFSC", v.ifsc || "—"],
      ],
    },
    refs: one
      ? [
          ["Reference No.", one.reference],
          ["Dated", fmtDate(one.date)],
          ["Entry Type", one.type],
          ["Issued On", fmtDate(today())],
        ]
      : [
          ["Statement Date", fmtDate(today())],
          ["Period", period],
          ["No. of Entries", String(entries.length)],
          ["Outstanding As On", fmtDate(last?.date)],
        ],
    columns: [
      { head: ["Date", ""], width: 62 },
      { head: ["Particulars", ""], width: 0, bold: true },
      { head: ["Payable", "(+)"], width: 72, right: true },
      { head: ["Discount", "(-)"], width: 64, right: true },
      { head: ["Paid", "(-)"], width: 72, right: true },
      { head: ["Outstanding", "(Rs.)"], width: 80, right: true, bold: true },
    ],
    rows: entries.map((l) => [fmtDate(l.date), [l.type, l.reference], amt(l.payable), amt(l.discount), amt(l.paid), nf(l.runningOutstanding)]),
    before: one
      ? one.discount
        ? [["Discount", nf(one.discount)]]
        : []
      : [
          ["Total Payable (+)", nf(sum(entries, (l) => l.payable))],
          ["Total Discount (-)", nf(sum(entries, (l) => l.discount ?? 0))],
          ["Total Paid (-)", nf(sum(entries, (l) => l.paid))],
        ],
    totalLabel,
    total,
    after: one ? [["Outstanding after entry", nf(closing)]] : [],
    highlight: ["Total Paid (-)", "Outstanding after entry"],
    highlightTotal: true,
    words: `${inrInWords(total)} (Rs. ${nf(total)})`,
    currencyNote: "All amounts are in Indian Rupees (Rs.)",
    declaration: one
      ? "Certified that the above entry has been recorded in the vendor's account in our books."
      : "Certified that the above statement is a true extract of the vendor's account as recorded in our books.",
    signatureLabel: "Vendor's Seal and Signature",
  });
}
