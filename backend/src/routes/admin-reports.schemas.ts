import { z } from 'zod';
import { DASHBOARD_DATE_RANGES } from '@thehomez/shared-types';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

export const adminReportsQuerySchema = z.object({
  dateRange: z.enum(DASHBOARD_DATE_RANGES).default('30d'),
  startDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid startDate')
    .optional(),
  endDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid endDate')
    .optional(),
  serviceAreaId: z.string().trim().regex(objectIdRegex, 'Invalid serviceAreaId').optional(),
  customerSegment: z.enum(['B2B', 'B2C']).optional(),
  partnerId: z.string().trim().regex(objectIdRegex, 'Invalid partnerId').optional(),
});

export type AdminReportsQueryInput = z.infer<typeof adminReportsQuerySchema>;
