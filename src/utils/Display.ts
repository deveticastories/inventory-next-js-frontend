import type { Billing, Customer, PurchaseEntry, RefundMode, Vendor } from "@/types";
import { BAL_EPS, fmtDate } from "./Format";

/* Populated-or-id references from the API → display names. */
export const vendorName = (v: Vendor | { vendorName: string } | string | null | undefined) =>
  v && typeof v === "object" ? v.vendorName : "—";

/** Staff display name; older admin records only have firstName / lastName / email. */
export const staffName = (u: { staffName?: string; firstName?: string; lastName?: string; email?: string } | string | null | undefined) =>
  u && typeof u === "object" ? u.staffName || [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email || "—" : "—";

export const customerName = (c: Customer | { name: string } | string | null | undefined) =>
  c && typeof c === "object" ? c.name : "—";

/** Dropdown options for purchase invoices. */
export const purchaseOptions = (purchases: PurchaseEntry[]) =>
  purchases.map((p) => ({ value: p._id, label: `${p.invoiceNo} — ${vendorName(p.vendor)} (${fmtDate(p.purchaseDate)})` }));

/* Customer invoice payment position (amounts come from the API). */
type Payable = { paidAmount?: number; receivedAmount: number; balanceAmount: number; refundDue?: number; refundedAmount?: number };

/** Everything the customer has paid: on the invoice itself + receipt entries. */
export const totalPaid = (b: Payable) => (b.paidAmount ?? 0) + b.receivedAmount;

export type InvoiceStatus = "Refund due" | "Refunded" | "Paid" | "Partial" | "Unpaid";

/** "Refund due" only while an overpayment is still unreturned; one settled by a return reads "Refunded". */
export const invoiceStatus = (b: Payable): InvoiceStatus =>
  (b.refundDue ?? 0) > 0.005
    ? "Refund due"
    : (b.refundedAmount ?? 0) > 0.005 && b.balanceAmount <= BAL_EPS
      ? "Refunded"
      : totalPaid(b) <= 0
        ? "Unpaid"
        : b.balanceAmount > BAL_EPS
          ? "Partial"
          : "Paid";

export const INVOICE_STATUS_TONE = { "Refund due": "info", Refunded: "ok", Paid: "ok", Partial: "warn", Unpaid: "neutral" } as const;

/** Dropdown options for customer invoices. */
export const billingOptions = (bills: Billing[]) =>
  bills.map((b) => ({ value: b._id, label: `${b.invoiceNo} — ${customerName(b.customer)}` }));

/** How a return's value can be settled with the customer. */
export const REFUND_MODES: RefundMode[] = ["Credit Adjustment", "Cash Refund", "Bank Transfer"];
