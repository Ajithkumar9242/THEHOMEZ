import { z } from 'zod';
import {
  ParentOrderStatus,
  FulfilmentStatus,
  PaymentStatus,
} from '@thehomez/shared-types';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const safeIntegerQuery = z
  .union([z.string(), z.number()])
  .refine(
    (val) => {
      if (typeof val === 'number') {
        return Number.isSafeInteger(val) && val >= 0;
      }
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (!/^[0-9]+$/.test(trimmed)) return false;
        const num = Number(trimmed);
        return Number.isSafeInteger(num) && num >= 0;
      }
      return false;
    },
    { message: 'Must be a valid non-negative integer' },
  )
  .transform((val) => (typeof val === 'number' ? val : Number(String(val).trim())));

export const adminOrderIdParamSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1, 'Order ID cannot be empty')
      .max(64, 'Order ID cannot exceed 64 characters'),
  })
  .strict();

export const adminFulfilmentUnitIdParamSchema = z
  .object({
    fulfilmentUnitId: z
      .string()
      .trim()
      .regex(OBJECT_ID_REGEX, 'fulfilmentUnitId must be a valid 24-character hexadecimal ObjectId'),
  })
  .strict();

export const adminOrderQuerySchema = z
  .object({
    page: safeIntegerQuery
      .refine((val) => val >= 1, { message: 'page must be at least 1' })
      .default(1),
    limit: safeIntegerQuery
      .refine((val) => val >= 1 && val <= 100, { message: 'limit must be between 1 and 100' })
      .default(20),
    search: z
      .string()
      .trim()
      .max(100, 'Search query cannot exceed 100 characters')
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    orderStatus: z.nativeEnum(ParentOrderStatus).optional(),
    paymentStatus: z.nativeEnum(PaymentStatus).optional(),
    partnerId: z
      .string()
      .trim()
      .regex(OBJECT_ID_REGEX, 'partnerId must be a valid 24-character hexadecimal ObjectId')
      .optional(),
    customerId: z
      .string()
      .trim()
      .regex(OBJECT_ID_REGEX, 'customerId must be a valid 24-character hexadecimal ObjectId')
      .optional(),
    serviceAreaId: z
      .string()
      .trim()
      .regex(OBJECT_ID_REGEX, 'serviceAreaId must be a valid 24-character hexadecimal ObjectId')
      .optional(),
    startDate: z.string().datetime({ offset: true }).optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/).optional()),
    endDate: z.string().datetime({ offset: true }).optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}/).optional()),
    sortBy: z.enum(['createdAt', 'grandTotalPaise', 'orderNumber']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export const adminCancelOrderSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, 'A substantive cancellation reason (minimum 5 characters) is required')
      .max(500, 'Reason cannot exceed 500 characters'),
  })
  .strict();

export const adminReassignPartnerSchema = z
  .object({
    newPartnerId: z
      .string()
      .trim()
      .regex(OBJECT_ID_REGEX, 'newPartnerId must be a valid 24-character hexadecimal ObjectId'),
    reason: z
      .string()
      .trim()
      .min(5, 'A substantive reassignment reason (minimum 5 characters) is required')
      .max(500, 'Reason cannot exceed 500 characters'),
  })
  .strict();

export const adminUpdateFulfilmentStatusSchema = z
  .object({
    status: z.nativeEnum(FulfilmentStatus),
    reason: z
      .string()
      .trim()
      .min(5, 'A substantive reason (minimum 5 characters) is required')
      .max(500, 'Reason cannot exceed 500 characters'),
  })
  .strict();

export type AdminOrderQuery = z.infer<typeof adminOrderQuerySchema>;
export type AdminCancelOrderInput = z.infer<typeof adminCancelOrderSchema>;
export type AdminReassignPartnerInput = z.infer<typeof adminReassignPartnerSchema>;
export type AdminUpdateFulfilmentStatusInput = z.infer<typeof adminUpdateFulfilmentStatusSchema>;
