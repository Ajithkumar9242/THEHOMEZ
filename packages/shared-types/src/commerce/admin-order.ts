import { type MoneyPaise } from '../common/money.js';
import { type ParentOrderStatus } from './order-status.js';
import { type FulfilmentStatus } from './fulfilment-status.js';
import { type PaymentStatus } from './payment-status.js';
import { type DeliveryMode } from './delivery-mode.js';
import { type ICheckoutDeliveryAddressSnapshot } from './checkout.js';
import { type CommerceCustomerSegment } from './cart.js';

/**
 * Immutable Order Line-Item Snapshot
 * Preserves catalog, variant, unit, and pricing data at time of checkout (BR-007).
 */
export interface IAdminOrderLineItem {
  productId: string;
  variantId?: string | null;
  sku: string;
  title: string;
  brand: string;
  unitCode: string;
  quantityPrecision: number;
  quantity: string;
  unitPricePaise: MoneyPaise;
  lineSubtotalPaise: MoneyPaise;
  taxRatePercentage?: number;
  taxPaise?: MoneyPaise;
}

/**
 * Sub-Order Fulfilment Unit Status Transition Record
 */
export interface IFulfilmentStatusHistoryEntry {
  status: FulfilmentStatus;
  changedBy: string;
  timestamp: string;
  reason?: string;
}

/**
 * Child Fulfilment Unit (Vendor Sub-Order) Contract
 */
export interface IAdminFulfilmentUnitDto {
  id: string;
  fulfilmentUnitNumber: string;
  parentOrderId: string;
  partnerId: string;
  partnerName?: string;
  partnerBusinessName?: string;
  deliveryMode: DeliveryMode;
  items: IAdminOrderLineItem[];
  subtotalPaise: MoneyPaise;
  deliveryFeePaise: MoneyPaise;
  totalPaise: MoneyPaise;
  fulfilmentStatus: FulfilmentStatus;
  statusHistory: IFulfilmentStatusHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Parent Order Status Transition Record
 */
export interface IOrderStatusHistoryEntry {
  status: ParentOrderStatus;
  changedBy: string;
  timestamp: string;
  reason?: string;
}

/**
 * Order Directory List Item DTO (Server-side paginated summary)
 */
export interface IAdminOrderListItemDto {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerSegment: CommerceCustomerSegment;
  deliveryAddress: ICheckoutDeliveryAddressSnapshot;
  serviceAreaId: string;
  serviceAreaName?: string;
  itemCount: number;
  fulfilmentUnitCount: number;
  materialSubtotalPaise: MoneyPaise;
  deliveryFeePaise: MoneyPaise;
  taxTotalPaise: MoneyPaise;
  grandTotalPaise: MoneyPaise;
  orderStatus: ParentOrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Order Audit Log Record DTO
 */
export interface IAdminOrderAuditLogDto {
  id: string;
  orderId: string;
  fulfilmentUnitId?: string | null;
  action: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  reason?: string;
  previousState?: Record<string, unknown>;
  newState?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: string;
}

/**
 * Complete Order Detail Inspection DTO
 */
export interface IAdminOrderDetailDto extends IAdminOrderListItemDto {
  items: IAdminOrderLineItem[];
  fulfilmentUnits: IAdminFulfilmentUnitDto[];
  statusHistory: IOrderStatusHistoryEntry[];
  paymentDetails?: {
    gateway?: string;
    gatewayOrderId?: string;
    gatewayPaymentId?: string;
    amountPaise: MoneyPaise;
    status: PaymentStatus;
    paidAt?: string;
  };
  auditLogs: IAdminOrderAuditLogDto[];
}

/**
 * Paginated response envelope for order directory
 */
export interface IAdminOrderListResponseDto {
  items: IAdminOrderListItemDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

/**
 * Query filter parameters for order directory
 */
export interface IAdminOrderQuery {
  page?: number;
  limit?: number;
  search?: string;
  orderStatus?: ParentOrderStatus;
  paymentStatus?: PaymentStatus;
  partnerId?: string;
  customerId?: string;
  serviceAreaId?: string;
  startDate?: string;
  endDate?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: 'createdAt' | 'grandTotalPaise' | 'orderNumber';
  sortOrder?: 'asc' | 'desc';
}

/**
 * Request payload for administrative order cancellation
 */
export interface IAdminCancelOrderRequest {
  reason: string;
}

export type ICancelOrderDto = IAdminCancelOrderRequest;

/**
 * Request payload for sub-order partner reassignment
 */
export interface IAdminReassignPartnerRequest {
  newPartnerId: string;
  reason: string;
}

export type IReassignPartnerDto = IAdminReassignPartnerRequest;

/**
 * Request payload for fulfilment status update override
 */
export interface IAdminUpdateFulfilmentStatusRequest {
  status: FulfilmentStatus;
  reason: string;
}

export type IUpdateFulfilmentStatusDto = IAdminUpdateFulfilmentStatusRequest;

