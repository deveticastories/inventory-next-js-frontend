/**
 * Seller details printed at the top of every invoice / credit note PDF.
 * Taken from the buyer block of the company's supplier invoices — update here if anything changes.
 */
export const COMPANY = {
  name: "AL LIBAS GENERAL TRADING LLC",
  /** Address lines, printed as-is under the name. */
  address: ["Ajman, U.A.E."],
  emirate: "Ajman",
  country: "UAE",
  trn: "100062819600003",
} as const;
