import type { Order } from "@lkfashionmart/contracts";
import type { AuditTransaction } from "../platform/audit/audit.types.js";

export const ORDERS_PATHAO_PORT = Symbol("ORDERS_PATHAO_PORT");

export type PathaoOrderBookingSnapshot = {
  id: string;
  reference: string;
  /** References this Order carried before it was renumbered. */
  previousReferences?: string[];
  status: Order["status"];
  fulfillmentStatus: Order["fulfillmentStatus"];
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  customerInstructions: string | null;
  itemQuantity: number;
  codAmountDueBdt: number;
};

export type PathaoBookingClaimStatus =
  "submitting" | "booked" | "outcome_unknown" | "reconciliation_required";

export type PathaoBookingClaimSnapshot = {
  orderId: string;
  status: PathaoBookingClaimStatus;
};

export type PathaoBookingClaimUpdate = {
  orderId: string;
  commandId: string;
  requestFingerprint: string;
  status: PathaoBookingClaimStatus;
  lastErrorCode: string | null;
};

export type PathaoBookingClaimIdentity = Pick<
  PathaoBookingClaimUpdate,
  "orderId" | "commandId" | "requestFingerprint"
>;

export type PathaoOrderReference = { id: string; reference: string };

export type PathaoDispatchRecord = {
  orderId: string;
  bookingId: string;
  consignmentId: string;
  source: "status_sync" | "webhook";
};

export interface OrdersPathaoPort {
  getPathaoBookingClaimStatus(
    orderId: string,
  ): Promise<PathaoBookingClaimStatus | null>;
  getPathaoBookingClaimStatuses(
    orderIds: readonly string[],
  ): Promise<PathaoBookingClaimSnapshot[]>;
  getPathaoBookingSnapshot(
    orderId: string,
  ): Promise<PathaoOrderBookingSnapshot>;
  beginPathaoBookingClaim(
    orderId: string,
    commandId: string,
    requestFingerprint: string,
    status: "submitting" | "reconciliation_required",
    expectedItemQuantity?: number,
  ): Promise<PathaoOrderBookingSnapshot>;
  assertPathaoBookingClaim(
    orderId: string,
    commandId: string,
    requestFingerprint: string,
  ): Promise<void>;
  setPathaoBookingClaim(update: PathaoBookingClaimUpdate): Promise<void>;
  setPathaoBookingClaimWithinTransaction(
    transaction: AuditTransaction,
    update: PathaoBookingClaimUpdate,
  ): Promise<void>;
  setPathaoBookingClaimsWithinTransaction(
    transaction: AuditTransaction,
    updates: readonly PathaoBookingClaimUpdate[],
  ): Promise<void>;
  getStaleSubmittingPathaoBookingClaims(
    transaction: AuditTransaction,
    limit: number,
  ): Promise<PathaoBookingClaimUpdate[]>;
  removeOrphanedPathaoBookingClaims(
    transaction: AuditTransaction,
    claims: readonly PathaoBookingClaimIdentity[],
  ): Promise<void>;
  /** Removes the claim only while it is in one of the given states. */
  releasePathaoBookingClaimWithinTransaction(
    transaction: AuditTransaction,
    orderId: string,
    statuses: readonly PathaoBookingClaimStatus[],
  ): Promise<boolean>;
  recordPathaoDispatchWithinTransaction(
    transaction: AuditTransaction,
    record: PathaoDispatchRecord,
  ): Promise<boolean>;
  undoPathaoHandoffWithinTransaction(
    transaction: AuditTransaction,
    orderId: string,
  ): Promise<void>;
  getOrderReferences(
    orderIds: readonly string[],
  ): Promise<PathaoOrderReference[]>;
  authorizePathaoTrackingRead(
    orderId: string,
    customerId: string | undefined,
    signedCookies: Record<string, string>,
  ): Promise<void>;
  getOrderIdForCustomerTracking(
    reference: string,
    phone: string,
  ): Promise<string>;
}
