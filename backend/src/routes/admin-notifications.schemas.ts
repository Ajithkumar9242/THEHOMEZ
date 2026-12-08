import { z } from 'zod';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const codeRegex = /^[A-Z0-9_]{3,64}$/;
const variableNameRegex = /^[a-zA-Z0-9_]{1,50}$/;

export const notificationTemplateIdParamSchema = z.object({
  id: z.string().trim().regex(objectIdRegex, 'Invalid template ID format'),
});

export const notificationTemplateQuerySchema = z.object({
  channel: z.enum(['SMS', 'EMAIL', 'PUSH']).optional(),
  activeOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  search: z.string().trim().max(100).optional(),
});

export const createNotificationTemplateSchema = z
  .object({
    code: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .pipe(z.string().regex(codeRegex, 'Template code must be 3-64 uppercase alphanumeric or underscore characters')),
    eventCode: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .pipe(z.string().regex(codeRegex, 'Event code must be 3-64 uppercase alphanumeric or underscore characters')),
    name: z.string().trim().min(2).max(120),
    channel: z.enum(['SMS', 'EMAIL', 'PUSH']),
    subject: z.string().trim().max(200).optional(),
    body: z.string().trim().min(1).max(4000),
    variables: z.array(z.string().trim().regex(variableNameRegex, 'Invalid variable name')).max(50),
    providerTemplateId: z.string().trim().max(128).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateNotificationTemplateSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    subject: z.string().trim().max(200).optional(),
    body: z.string().trim().min(1).max(4000).optional(),
    variables: z.array(z.string().trim().regex(variableNameRegex, 'Invalid variable name')).max(50).optional(),
    providerTemplateId: z.string().trim().max(128).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const previewNotificationTemplateSchema = z
  .object({
    subject: z.string().trim().max(200).optional(),
    body: z.string().trim().min(1).max(4000),
    variables: z.array(z.string().trim().regex(variableNameRegex, 'Invalid variable name')).max(50),
    sampleValues: z.record(z.string(), z.string().max(500)),
  })
  .strict();

export const notificationLogQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  channel: z.enum(['SMS', 'EMAIL', 'PUSH']).optional(),
  status: z.enum(['SENT', 'FAILED', 'SKIPPED', 'STUBBED']).optional(),
  eventCode: z.string().trim().max(64).optional(),
  search: z.string().trim().max(100).optional(),
});
