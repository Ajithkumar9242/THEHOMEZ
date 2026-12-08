import { z } from 'zod';
import { type MoneyPaise } from '../common/money.js';
import { ParentOrderStatus } from './order-status.js';
import { type FulfilmentStatus } from './fulfilment-status.js';
import { type PaymentStatus } from './payment-status.js';
import { type DeliveryMode } from './delivery-mode.js';
import { type CommerceCustomerSegment } from './cart.js';

export const CUSTOMER_ORDER_ERROR_CODES = {
  ORDER_NOT_FOUND: 'ORDER_NOT_FOUND',
  INVALID_ORDER_NUMBER: 'INVALID_ORDER_NUMBER',
  CUSTOMER_IDENTITY_REQUIRED: 'CUSTOMER_IDENTITY_REQUIRED',
} as const;

export type CustomerOrderErrorCode =
  (typeof CUSTOMER_ORDER_ERROR_CODES)[keyof typeof CUSTOMER_ORDER_ERROR_CODES];

export interface ICustomerOrderLineItemDto {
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

export interface ICustomerOrderStatusHistoryEntryDto {
  status: ParentOrderStatus;
  timestamp: string;
  reason?: string | null;
}

export interface ICustomerFulfilmentStatusHistoryEntryDto {
  status: FulfilmentStatus;
  timestamp: string;
  reason?: string | null;
}

export interface ICustomerFulfilmentUnitDto {
  fulfilmentUnitNumber: string;
  partnerDisplayName: string;
  deliveryMode: DeliveryMode;
  items: ICustomerOrderLineItemDto[];
  subtotalPaise: MoneyPaise;
  deliveryFeePaise: MoneyPaise;
  totalPaise: MoneyPaise;
  fulfilmentStatus: FulfilmentStatus;
  statusHistory: ICustomerFulfilmentStatusHistoryEntryDto[];
  cancellationReason?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ICustomerOrderDeliveryAddressDto {
  label: string;
  recipientName: string;
  phone: string;
  streetAddress: string;
  landmark?: string | null;
  city: string;
  state: string;
  pincode: string;
  siteContactPerson?: {
    name?: string;
    phone?: string;
    role?: string;
  } | null;
  heavyVehicleAccessInstructions?: string | null;
}

export interface ICustomerOrderListItemDto {
  orderNumber: string;
  orderStatus: ParentOrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod?: string;
  currency: 'INR';
  itemCount: number;
  fulfilmentUnitCount: number;
  fulfilmentStatuses: FulfilmentStatus[];
  materialSubtotalPaise: MoneyPaise;
  deliveryFeePaise: MoneyPaise;
  taxTotalPaise: MoneyPaise;
  grandTotalPaise: MoneyPaise;
  deliveryCity: string;
  deliveryPincode: string;
  createdAt: string;
  updatedAt: string;
}

export interface ICustomerOrderDetailDto extends ICustomerOrderListItemDto {
  customerSegment: CommerceCustomerSegment;
  deliveryAddress: ICustomerOrderDeliveryAddressDto;
  serviceArea: {
    name: string;
    city: string;
    state: string;
  };
  items: ICustomerOrderLineItemDto[];
  fulfilmentUnits: ICustomerFulfilmentUnitDto[];
  statusHistory: ICustomerOrderStatusHistoryEntryDto[];
  paymentSummary?: {
    status: PaymentStatus;
    amountPaise: MoneyPaise;
    paidAt?: string | null;
  };
  cancellationReason?: string | null;
  cancelledAt?: string | null;
}

export interface ICustomerOrderListResponseDto {
  items: ICustomerOrderListItemDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export const customerOrderListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
    status: z.nativeEnum(ParentOrderStatus).optional(),
  })
  .strict();

export type CustomerOrderListQueryInput = z.infer<typeof customerOrderListQuerySchema>;

export const customerOrderNumberParamSchema = z
  .object({
    orderNumber: z
      .string()
      .trim()
      .min(3, 'Order number is required')
      .max(50, 'Order number is too long')
      .transform((val) => val.toUpperCase())
      .refine((val) => /^[A-Z0-9][A-Z0-9_-]{2,49}$/.test(val), 'Invalid order number format'),
  })
  .strict();

export type CustomerOrderNumberParamInput = z.infer<typeof customerOrderNumberParamSchema>;
