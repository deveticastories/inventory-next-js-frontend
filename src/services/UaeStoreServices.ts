import { ENDPOINTS } from "@/constants/ApiConstants";
import type { RefundMode, ReturnInvoice, ReturnReason, ReturnType, Returnable, UaeMainStock, UaeReturnRow, WithSummary } from "@/types";
import { api, getAllPages, getData } from "./ApiClient";

type UaeSort = "date" | "style" | "product";

export const getUaeMainStock = (search?: string, sortBy?: UaeSort) =>
  api.get<WithSummary<UaeMainStock>>(ENDPOINTS.uaeStore.mainStock, { search, sortBy });

export const getUaeReturnStock = (search?: string, sortBy?: UaeSort) =>
  api.get<WithSummary<UaeReturnRow>>(ENDPOINTS.uaeStore.returnStock, { search, sortBy });

/** Invoice lines with how much can still be returned. */
export const getReturnable = (invoiceId: string) => getData<Returnable>(ENDPOINTS.uaeStore.returnable(invoiceId));

export interface CreateReturnInput {
  invoice: string;
  returnType: ReturnType;
  reason: ReturnReason;
  refundMode: RefundMode;
  remarks?: string;
  /** Required for Partial; Fully returns every returnable line. */
  products?: { billingProduct: string; qty: number }[];
}

/** Books a customer return into UAE_RETURN STORE and updates the invoice balance. */
export const createReturn = (input: CreateReturnInput) => api.post(ENDPOINTS.uaeStore.root, input);

/** Every booked return, newest first, with its invoice and customer. */
export const getAllReturnInvoices = () => getAllPages<ReturnInvoice>(ENDPOINTS.uaeStore.root);

/** Moves non-damaged returned qty back to UAE_MAIN STORE. */
export const moveReturnToMain = (input: { returnId: string; returnProduct: string; qty: number }) =>
  api.post(ENDPOINTS.uaeStore.moveToMain, input);

export const deleteReturn = (id: string) => api.delete(ENDPOINTS.uaeStore.byId(id));

export interface UpdateReturnInput {
  reason?: ReturnReason;
  refundMode?: RefundMode;
  remarks?: string;
  returnDate?: string;
  /** Return lines by id with the corrected returned qty. */
  products?: { _id: string; qty: number }[];
}

/** Edits a booked return; the invoice's return, net and balance amounts are recomputed. */
export const updateReturn = (id: string, input: UpdateReturnInput) => api.put(ENDPOINTS.uaeStore.byId(id), input);
