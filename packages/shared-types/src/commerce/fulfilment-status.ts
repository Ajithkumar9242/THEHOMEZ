/**
 * Suggested Vendor Fulfilment Unit (Sub-Order) Lifecycle States
 * Defined in SRS Section 8.2 and Section 5.13 (FR-FUL-005)
 */
export enum FulfilmentStatus {
  PENDING_ASSIGNMENT = 'PENDING_ASSIGNMENT',
  ASSIGNED = 'ASSIGNED',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
  PREPARING = 'PREPARING',
  READY_FOR_DISPATCH = 'READY_FOR_DISPATCH',
  DISPATCHED = 'DISPATCHED',
  DELIVERED = 'DELIVERED',
  FAILED_DELIVERY = 'FAILED_DELIVERY',
  CANCELLED = 'CANCELLED',
  RETURNED = 'RETURNED',
}

/**
 * Permitted Fulfilment Status Transitions
 * Derived strictly from SRS Architecture (system-architecture.md § 3.2).
 * FAILED_DELIVERY supports retry to READY_FOR_DISPATCH.
 * DELIVERED, CANCELLED, and RETURNED are terminal (no outgoing transitions).
 */
export const PERMITTED_FULFILMENT_TRANSITIONS: Readonly<Record<FulfilmentStatus, readonly FulfilmentStatus[]>> = {
  [FulfilmentStatus.PENDING_ASSIGNMENT]: [FulfilmentStatus.ASSIGNED, FulfilmentStatus.CANCELLED],
  [FulfilmentStatus.ASSIGNED]: [FulfilmentStatus.ACCEPTED, FulfilmentStatus.REJECTED, FulfilmentStatus.CANCELLED],
  [FulfilmentStatus.ACCEPTED]: [FulfilmentStatus.PREPARING, FulfilmentStatus.CANCELLED],
  [FulfilmentStatus.REJECTED]: [FulfilmentStatus.PENDING_ASSIGNMENT, FulfilmentStatus.CANCELLED],
  [FulfilmentStatus.PREPARING]: [FulfilmentStatus.READY_FOR_DISPATCH, FulfilmentStatus.CANCELLED],
  [FulfilmentStatus.READY_FOR_DISPATCH]: [FulfilmentStatus.DISPATCHED, FulfilmentStatus.CANCELLED],
  [FulfilmentStatus.DISPATCHED]: [FulfilmentStatus.DELIVERED, FulfilmentStatus.FAILED_DELIVERY],
  [FulfilmentStatus.FAILED_DELIVERY]: [FulfilmentStatus.READY_FOR_DISPATCH],
  [FulfilmentStatus.DELIVERED]: [],
  [FulfilmentStatus.CANCELLED]: [],
  [FulfilmentStatus.RETURNED]: [],
};
