import { Types } from 'mongoose';
import type { AuditProvenanceSourceCollection, AuditScalarValue } from '@thehomez/shared-types';
import type { QuarantineReasonCode } from '../../../../models/audit-migration-quarantine.model.js';
import type { QuarantineDirective, SourceCursor } from '../types.js';

export const OBJECT_ID_HEX_REGEX = /^[0-9a-fA-F]{24}$/;

export function toObjectIdHex(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return OBJECT_ID_HEX_REGEX.test(trimmed) ? trimmed : null;
  }
  if (typeof val === 'object' && typeof (val as any).toHexString === 'function') {
    const hex = (val as any).toHexString();
    return OBJECT_ID_HEX_REGEX.test(hex) ? hex : null;
  }
  if (typeof val === 'object' && typeof (val as any).toString === 'function') {
    const str = (val as any).toString();
    return OBJECT_ID_HEX_REGEX.test(str) ? str : null;
  }
  return null;
}

export function toValidDate(val: unknown): Date | null {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return val;
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val);
    return !isNaN(d.getTime()) ? d : null;
  }
  return null;
}

export function buildCompoundCursorFilter(
  cursor: SourceCursor,
  cutoffTimestamp: Date,
): Record<string, unknown> {
  const baseCutoff = { createdAt: { $lte: cutoffTimestamp } };
  if (!cursor.timestamp || !cursor.id) {
    return baseCutoff;
  }
  return {
    $and: [
      baseCutoff,
      {
        $or: [
          { createdAt: { $gt: cursor.timestamp } },
          {
            createdAt: cursor.timestamp,
            _id: { $gt: new Types.ObjectId(cursor.id) },
          },
        ],
      },
    ],
  };
}

export function makeQuarantine(
  sourceCollection: AuditProvenanceSourceCollection,
  sourceId: string,
  reasonCode: QuarantineReasonCode,
  failureCategory: string,
  diagnostics: Record<string, AuditScalarValue> = {},
): QuarantineDirective {
  return {
    status: 'QUARANTINE',
    sourceCollection,
    sourceId,
    reasonCode,
    failureCategory,
    diagnostics,
  };
}
