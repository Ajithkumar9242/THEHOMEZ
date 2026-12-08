import { z } from 'zod';
import {
  APPROVED_ACTOR_TYPES,
  APPROVED_AUDIT_ACTIONS,
  APPROVED_ENTITY_TYPES,
} from '../models/audit-log.model.js';

export const auditLogQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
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
  action: z.enum(APPROVED_AUDIT_ACTIONS as [string, ...string[]]).optional(),
  entityType: z.enum(APPROVED_ENTITY_TYPES as [string, ...string[]]).optional(),
  entityId: z.string().trim().min(1).max(64).optional(),
  actorId: z.string().trim().min(1).max(64).optional(),
  actorType: z.enum(APPROVED_ACTOR_TYPES as [string, ...string[]]).optional(),
  search: z.string().trim().max(100).optional(),
  sortBy: z.enum(['timestamp']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
});
