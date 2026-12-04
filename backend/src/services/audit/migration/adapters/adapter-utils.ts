import { Types, type Model } from 'mongoose';
import type { AuditProvenanceSourceCollection, AuditScalarValue } from '@thehomez/shared-types';
import type { QuarantineReasonCode } from '../../../../models/audit-migration-quarantine.model.js';
import type { AdapterBatchFetchResult, QuarantineDirective, SourceCursor } from '../types.js';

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
  const baseCutoff = { createdAt: { $type: 'date', $lte: cutoffTimestamp } };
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

/**
 * Deterministically fetches historical records in two phases:
 * 1. While `cursor.timestamp` is null, surfaces records with missing/null/non-Date `createdAt`
 *    ordered by `{ _id: 1 }` so `mapItem` can quarantine them as `INVALID_TIMESTAMP`.
 * 2. Once exhausted, fetches valid `Date` records with `createdAt <= cutoffTimestamp`
 *    ordered by `{ createdAt: 1, _id: 1 }`.
 */
export async function fetchCreatedAtBatch<TDoc extends { _id: unknown; createdAt?: unknown }>(
  model: Model<any>,
  cursor: SourceCursor,
  batchSize: number,
  cutoffTimestamp: Date,
  projection?: Record<string, 0 | 1>,
): Promise<AdapterBatchFetchResult<TDoc>> {
  if (!cursor.timestamp) {
    const invalidFilter: Record<string, unknown> = {
      createdAt: { $not: { $type: 'date' } },
      ...(cursor.id ? { _id: { $gt: new Types.ObjectId(cursor.id) } } : {}),
    };
    const invalidQuery = model.find(invalidFilter);
    if (projection) invalidQuery.select(projection);
    const invalidItems = await invalidQuery
      .sort({ _id: 1 })
      .limit(batchSize)
      .lean<TDoc[]>();

    if (invalidItems.length > 0) {
      const lastInvalid = invalidItems[invalidItems.length - 1]!;
      return {
        items: invalidItems,
        nextCursor: {
          timestamp: null,
          id: toObjectIdHex(lastInvalid._id) ?? cursor.id,
        },
      };
    }
  }

  const validFilter = buildCompoundCursorFilter(cursor, cutoffTimestamp);
  const validQuery = model.find(validFilter);
  if (projection) validQuery.select(projection);
  const items = await validQuery
    .sort({ createdAt: 1, _id: 1 })
    .limit(batchSize)
    .lean<TDoc[]>();

  const last = items[items.length - 1];
  const nextCursor: SourceCursor = last
    ? {
        timestamp: toValidDate(last.createdAt) ?? cursor.timestamp,
        id: toObjectIdHex(last._id) ?? cursor.id,
      }
    : cursor;

  return { items, nextCursor };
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
