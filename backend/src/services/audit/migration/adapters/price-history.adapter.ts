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
  fetchCreatedAtBatch,
  makeQuarantine,
  toObjectIdHex,
  toValidDate,
} from './adapter-utils.js';

const PRICE_ACTION_MAP: Record<string, AuditAction> = {
  CREATED: 'PRICING_CREATED',
  UPDATED: 'PRICING_UPDATED',
  DEACTIVATED: 'PRICING_DEACTIVATED',
};

function sanitizeTiers(raw: unknown): { ok: true; tiers: AuditStructuredTier[] } | { ok: false } {
  if (raw === null || raw === undefined) return { ok: true, tiers: [] };
  if (!Array.isArray(raw) || raw.length > 50) return { ok: false };
  const tiers: AuditStructuredTier[] = [];
  for (const t of raw) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) {
      return { ok: false };
    }
    const minQuantity = (t as Record<string, unknown>).minQuantity;
    const pricePaise = (t as Record<string, unknown>).pricePaise;
    const validMinQty =
      (typeof minQuantity === 'string' && minQuantity.trim().length > 0 && minQuantity.trim().length <= 64) ||
      (typeof minQuantity === 'number' && Number.isFinite(minQuantity) && minQuantity > 0);
    if (!validMinQty || typeof pricePaise !== 'number' || !Number.isFinite(pricePaise) || pricePaise < 0) {
      return { ok: false };
    }
    tiers.push({
      minQuantity: typeof minQuantity === 'string' ? minQuantity.trim() : minQuantity,
      pricePaise,
    });
  }
  return { ok: true, tiers };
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
    return fetchCreatedAtBatch<IPriceHistoryDocument>(
      PriceHistoryModel,
      cursor,
      batchSize,
      cutoffTimestamp,
      { _id: 1, createdAt: 1, action: 1, changedBy: 1, pricingId: 1,
        previousB2cPricePaise: 1, newB2cPricePaise: 1, previousB2cMrpPaise: 1, newB2cMrpPaise: 1,
        previousB2bPricePaise: 1, newB2bPricePaise: 1, previousTiers: 1, newTiers: 1, changeReason: 1 },
    );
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

    const prevTiersRes = sanitizeTiers(doc.previousTiers);
    const nextTiersRes = sanitizeTiers(doc.newTiers);
    if (!prevTiersRes.ok || !nextTiersRes.ok) {
      return [
        makeQuarantine(
          this.sourceCollection,
          sourceId,
          'UNSUPPORTED_OR_SENSITIVE_STATE',
          'INVALID_PRICING_TIERS',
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

    if (doc.previousB2cMrpPaise != null || doc.newB2cMrpPaise != null) {
      changes.push({
        field: 'b2cMrpPaise',
        oldValue: doc.previousB2cMrpPaise ?? null,
        newValue: doc.newB2cMrpPaise ?? null,
      });
    }

    if (doc.previousB2bPricePaise != null || doc.newB2bPricePaise != null) {
      changes.push({
        field: 'b2bPricePaise',
        oldValue: doc.previousB2bPricePaise ?? null,
        newValue: doc.newB2bPricePaise ?? null,
      });
    }

    if (prevTiersRes.tiers.length > 0 || nextTiersRes.tiers.length > 0) {
      changes.push({
        field: 'tiers',
        oldValue: prevTiersRes.tiers,
        newValue: nextTiersRes.tiers,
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
