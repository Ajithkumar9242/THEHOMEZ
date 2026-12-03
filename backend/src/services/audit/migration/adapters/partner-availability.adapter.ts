import {
  PartnerAvailabilityHistoryModel,
  type IPartnerAvailabilityHistoryDocument,
} from '../../../../models/partner-availability-history.model.js';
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

/**
 * Historical Partner Availability Adapter.
 *
 * Per Approved Decision #1:
 * `partner_availability_history` stores only `changedBy: ObjectId` without historical
 * `actorType` or `actorRole`. Do NOT infer STAFF or PARTNER from the current `UserModel`.
 * Historical records lacking reliable actor identity are quarantined as `ACTOR_IDENTITY_UNRESOLVED`.
 */
export class PartnerAvailabilitySourceAdapter
  implements IHistoricalAuditSourceAdapter<IPartnerAvailabilityHistoryDocument>
{
  public readonly sourceCollection = 'partner_availability_history' as const;

  public async fetchBatch(
    cursor: SourceCursor,
    batchSize: number,
    cutoffTimestamp: Date,
  ): Promise<AdapterBatchFetchResult<IPartnerAvailabilityHistoryDocument>> {
    const filter = buildCompoundCursorFilter(cursor, cutoffTimestamp);
    const items = await PartnerAvailabilityHistoryModel.find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .limit(batchSize)
      .lean<IPartnerAvailabilityHistoryDocument[]>();

    const last = items[items.length - 1];
    const nextCursor: SourceCursor = last
      ? {
          timestamp: toValidDate(last.createdAt) ?? cursor.timestamp,
          id: toObjectIdHex(last._id) ?? cursor.id,
        }
      : cursor;

    return { items, nextCursor };
  }

  public mapItem(doc: IPartnerAvailabilityHistoryDocument): AdapterItemOutcome[] {
    const sourceId = toObjectIdHex(doc._id) ?? String(doc._id || 'UNKNOWN');

    const timestamp = toValidDate(doc.createdAt);
    if (!timestamp) {
      return [
        makeQuarantine(this.sourceCollection, sourceId, 'INVALID_TIMESTAMP', 'TIMESTAMP_INVALID'),
      ];
    }

    const changedByHex = toObjectIdHex(doc.changedBy);

    return [
      makeQuarantine(
        this.sourceCollection,
        sourceId,
        'ACTOR_IDENTITY_UNRESOLVED',
        'HISTORICAL_ACTOR_TYPE_UNAVAILABLE',
        {
          hasChangedBy: Boolean(changedByHex),
          partnerProductId: toObjectIdHex(doc.partnerProductId),
          partnerId: toObjectIdHex(doc.partnerId),
        },
      ),
    ];
  }
}

export const partnerAvailabilitySourceAdapter = new PartnerAvailabilitySourceAdapter();
