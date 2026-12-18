import type { Customer, StatementInvoice } from "@/types";
import { aedInWords, fmtDate, nf, sum, today } from "./Format";
import { statementPdf } from "./StatementPdf";

/** Customer statement in the boxed invoice format; `returnDates` lists each invoice's return dates. */
export function customerStatementPdf(
  c: Customer,
  invoices: StatementInvoice[],
  returnDates: (b: StatementInvoice) => string[],
  period: string,
) {
  const one = invoices.length === 1 ? invoices[0]! : null;
  const amt = (n?: number) => (n ? nf(n) : "—");
  const balance = sum(invoices, (b) => b.balanceAmount);
  const totals: [string, string][] = [
    ["Invoice Amount", nf(sum(invoices, (b) => b.invoiceTotal))],
    ["Less: Return Value", nf(sum(invoices, (b) => b.returnAmount))],
    ["Paid at billing", nf(sum(invoices, (b) => b.paidAmount ?? 0))],
    ["Received Amount", nf(sum(invoices, (b) => b.receivedAmount))],
  ];
  const refunded = sum(invoices, (b) => b.refundedAmount ?? 0);
  if (refunded > 0.005) totals.push(["Refunded on Return", nf(refunded)]);

  return statementPdf({
    title: "STATEMENT OF ACCOUNT",
    docName: "Statement",
    party: {
      label: "Customer",
      name: c.name,
      lines: c.address ? [c.address] : [],
      fields: [
        ["Mobile", c.contactNo || "—"],
        ...(c.whatsAppNo && c.whatsAppNo !== c.contactNo ? ([["WhatsApp", c.whatsAppNo]] as [string, string][]) : []),
        ...(c.email ? ([["Email", c.email]] as [string, string][]) : []),
      ],
    },
    refs: one
      ? [
          ["Invoice No.", one.invoiceNo],
          ["Invoice Date", fmtDate(one.date)],
          ["Return Date", returnDates(one).join(", ") || "—"],
          ["Statement Date", fmtDate(today())],
        ]
      : [
          ["Statement Date", fmtDate(today())],
          ["Period", period],
          ["No. of Invoices", String(invoices.length)],
          ["Currency", "AED"],
        ],
    columns: [
      { head: ["Invoice No.", ""], width: 0, bold: true },
      { head: ["Invoice", "Date"], width: 54 },
      { head: ["Invoice", "Amount"], width: 60, right: true },
      { head: ["Received", "Amount"], width: 58, right: true },
      { head: ["Balance", "(AED)"], width: 58, right: true, bold: true },
      { head: ["Return", "Date"], width: 54 },
      { head: ["Return", "Value"], width: 56, right: true },
      { head: ["Paid", "Amount"], width: 54, right: true },
    ],
    rows: invoices.map((b) => {
      const dates = b.returnAmount > 0 ? returnDates(b) : [];
      return [
        b.invoiceNo,
        fmtDate(b.date),
        nf(b.invoiceTotal),
        nf(b.receivedAmount),
        nf(b.balanceAmount),
        dates.length ? dates : "—",
        amt(b.returnAmount),
        nf(b.paidAmount ?? 0),
      ];
    }),
    before: totals,
    totalLabel: "Balance Due",
    total: balance,
    after: [],
    highlight: ["Paid at billing"],
    highlightTotal: true,
    words: `${aedInWords(balance)} (AED ${nf(balance)})`,
    currencyNote: "All amounts are in UAE Dirham (AED). Paid Amount is paid at billing; Received Amount is from receipt entries.",
    declaration: "Certified that the above statement is a true extract of the customer's account as recorded in our books.",
    signatureLabel: "Customer's Seal and Signature",
  });
}
