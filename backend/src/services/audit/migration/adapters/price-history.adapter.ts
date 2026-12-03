import type { AuditAction, AuditFieldChange, AuditStructuredTier } from '@thehomez/shared-types';
import {
  PriceHistoryModel,
  type IPriceHistoryDocument,
} from '../../../../models/price-history.model.js';
import type {
  AdapterBatchFetchResult,
  AdapterItemOutcome,
  IHistoricalAuditSourceAdapter,
  SourceCursor,
} from '../types.js';
import {
  buildCompoundCursorFilter,
  makeQuarantine,
  toObjectIdHex,
  toValidDate,
} from './adapter-utils.js';

const PRICE_ACTION_MAP: Record<string, AuditAction> = {
  CREATED: 'PRICING_CREATED',
  UPDATED: 'PRICING_UPDATED',
  DEACTIVATED: 'PRICING_DEACTIVATED',
};

function sanitizeTiers(raw: unknown): AuditStructuredTier[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t) => t && typeof t === 'object')
    .map((t) => ({
      minQuantity: (t as any).minQuantity,
      pricePaise: Number((t as any).pricePaise),
    }));
}

export class PriceHistorySourceAdapter
  implements IHistoricalAuditSourceAdapter<IPriceHistoryDocument>
{
  public readonly sourceCollection = 'price_history' as const;

  public async fetchBatch(
    cursor: SourceCursor,
    batchSize: number,
    cutoffTimestamp: Date,
  ): Promise<AdapterBatchFetchResult<IPriceHistoryDocument>> {
    const filter = buildCompoundCursorFilter(cursor, cutoffTimestamp);
    const items = await PriceHistoryModel.find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .limit(batchSize)
      .lean<IPriceHistoryDocument[]>();

    const last = items[items.length - 1];
    const nextCursor: SourceCursor = last
      ? {
          timestamp: toValidDate(last.createdAt) ?? cursor.timestamp,
          id: toObjectIdHex(last._id) ?? cursor.id,
        }
      : cursor;

    return { items, nextCursor };
  }

  public mapItem(doc: IPriceHistoryDocument): AdapterItemOutcome[] {
    const sourceId = toObjectIdHex(doc._id) ?? String(doc._id || 'UNKNOWN');

    const timestamp = toValidDate(doc.createdAt);
    if (!timestamp) {
      return [
        makeQuarantine(this.sourceCollection, sourceId, 'INVALID_TIMESTAMP', 'TIMESTAMP_INVALID'),
      ];
    }

    const mappedAction = PRICE_ACTION_MAP[String(doc.action || '')];
    if (!mappedAction) {
      return [
        makeQuarantine(
          this.sourceCollection,
          sourceId,
          'UNSUPPORTED_LEGACY_ACTION',
          'ACTION_UNSUPPORTED',
          { rawAction: String(doc.action || '') },
        ),
      ];
    }

    const actorId = toObjectIdHex(doc.changedBy);
    if (!actorId) {
      return [
        makeQuarantine(
          this.sourceCollection,
          sourceId,
          'ACTOR_IDENTITY_UNRESOLVED',
          'ACTOR_MISSING',
          { action: doc.action },
        ),
      ];
    }

    const pricingIdHex = toObjectIdHex(doc.pricingId);
    if (!pricingIdHex) {
      return [
        makeQuarantine(
          this.sourceCollection,
          sourceId,
          'MISSING_TARGET_ENTITY',
          'TARGET_MISSING',
          { action: doc.action },
        ),
      ];
    }

    const changes: AuditFieldChange[] = [
      {
        field: 'b2cPricePaise',
        oldValue: doc.previousB2cPricePaise ?? null,
        newValue: doc.newB2cPricePaise,
      },
    ];

    if (doc.previousB2cMrpPaise !== null || doc.newB2cMrpPaise !== null) {
      changes.push({
        field: 'b2cMrpPaise',
        oldValue: doc.previousB2cMrpPaise ?? null,
        newValue: doc.newB2cMrpPaise ?? null,
      });
    }

    if (doc.previousB2bPricePaise !== null || doc.newB2bPricePaise !== null) {
      changes.push({
        field: 'b2bPricePaise',
        oldValue: doc.previousB2bPricePaise ?? null,
        newValue: doc.newB2bPricePaise ?? null,
      });
    }

    const prevTiers = sanitizeTiers(doc.previousTiers);
    const nextTiers = sanitizeTiers(doc.newTiers);
    if (prevTiers.length > 0 || nextTiers.length > 0) {
      changes.push({
        field: 'tiers',
        oldValue: prevTiers,
        newValue: nextTiers,
      });
    }

    const reason =
      typeof doc.changeReason === 'string' && doc.changeReason.trim().length > 0
        ? doc.changeReason.trim().slice(0, 500)
        : undefined;

    return [
      {
        status: 'MAPPED',
        sourceCollection: this.sourceCollection,
        sourceId,
        event: {
          action: mappedAction,
          actor: {
            id: actorId,
            type: 'STAFF',
          },
          target: {
            entityType: 'PRICING',
            entityId: pricingIdHex,
          },
          reason,
          changes,
          timestamp,
          source: {
            collection: this.sourceCollection,
            id: sourceId,
          },
        },
      },
    ];
  }
}

export const priceHistorySourceAdapter = new PriceHistorySourceAdapter();
