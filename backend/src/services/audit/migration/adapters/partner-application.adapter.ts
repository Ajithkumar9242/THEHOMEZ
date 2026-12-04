import { Types } from 'mongoose';
import type { AuditAction, AuditFieldChange, PartnerApplicationStatus } from '@thehomez/shared-types';
import {
  PartnerApplicationModel,
  type IPartnerApplicationAuditSubdocument,
  type IPartnerApplicationDocument,
} from '../../../../models/partner-application.model.js';
import type {
  AdapterBatchFetchResult,
  AdapterItemOutcome,
  IHistoricalAuditSourceAdapter,
  SourceCursor,
} from '../types.js';
import { makeQuarantine, toObjectIdHex, toValidDate } from './adapter-utils.js';

const SUPPORTED_APP_ACTION_MAP: Record<string, AuditAction> = {
  APPLICATION_SUBMITTED: 'APPLICATION_SUBMITTED',
  APPLICATION_UNDER_REVIEW: 'APPLICATION_STATUS_CHANGED',
  APPLICATION_REJECTED: 'APPLICATION_REJECTED',
  APPLICATION_WITHDRAWN: 'APPLICATION_WITHDRAWN',
  APPLICATION_APPROVED: 'APPLICATION_APPROVED',
};

const EXPECTED_NEW_STATUS_BY_ACTION: Record<string, PartnerApplicationStatus> = {
  APPLICATION_SUBMITTED: 'SUBMITTED',
  APPLICATION_UNDER_REVIEW: 'UNDER_REVIEW',
  APPLICATION_REJECTED: 'REJECTED',
  APPLICATION_WITHDRAWN: 'WITHDRAWN',
  APPLICATION_APPROVED: 'APPROVED',
};

/**
 * Embedded Partner Application Audit History Adapter (`partner_applications.auditHistory`).
 *
 * Uses parent-document `_id` cursoring: fetches parent applications ordered by `{ _id: 1 }`
 * and processes ALL embedded `auditHistory[]` entries with `timestamp <= cutoffTimestamp`
 * for a parent before advancing the parent checkpoint.
 */
export class PartnerApplicationSourceAdapter
  implements IHistoricalAuditSourceAdapter<IPartnerApplicationDocument>
{
  public readonly sourceCollection = 'partner_applications.auditHistory' as const;
  private cutoffTimestamp: Date = new Date();

  public async fetchBatch(
    cursor: SourceCursor,
    batchSize: number,
    cutoffTimestamp: Date,
  ): Promise<AdapterBatchFetchResult<IPartnerApplicationDocument>> {
    this.cutoffTimestamp = cutoffTimestamp;
    const filter: Record<string, unknown> = {
      auditHistory: {
        $elemMatch: {
          $or: [
            { timestamp: { $lte: cutoffTimestamp } },
            { timestamp: { $not: { $type: 'date' } } },
          ],
        },
      },
    };
    if (cursor.id) {
      filter._id = { $gt: new Types.ObjectId(cursor.id) };
    }

    const items = await PartnerApplicationModel.find(filter)
      .select({ _id: 1, businessName: 1, auditHistory: 1 })
      .sort({ _id: 1 })
      .limit(batchSize)
      .lean<IPartnerApplicationDocument[]>();

    const last = items[items.length - 1];
    const nextCursor: SourceCursor = last
      ? {
          timestamp: null,
          id: toObjectIdHex(last._id) ?? cursor.id,
        }
      : cursor;

    return { items, nextCursor };
  }

  public mapItem(
    parentDoc: IPartnerApplicationDocument,
    cutoffOverride?: Date,
  ): AdapterItemOutcome[] {
    const parentIdHex = toObjectIdHex(parentDoc._id) ?? String(parentDoc._id || 'UNKNOWN');
    const cutoff = cutoffOverride ?? this.cutoffTimestamp;
    const entries = Array.isArray(parentDoc.auditHistory) ? parentDoc.auditHistory : [];
    const outcomes: AdapterItemOutcome[] = [];

    let lastKnownStatus: PartnerApplicationStatus | null = null;

    for (let idx = 0; idx < entries.length; idx++) {
      const entry = entries[idx] as IPartnerApplicationAuditSubdocument & { _id?: unknown };
      const entryTs = toValidDate(entry?.timestamp);

      // Skip entries strictly after cutoffTimestamp (handled by live AUD-4B dual-write)
      if (entryTs && entryTs.getTime() > cutoff.getTime()) {
        continue;
      }

      const subdocIdHex = toObjectIdHex(entry?._id);
      if (!subdocIdHex) {
        const syntheticId = `missing_id:${parentIdHex}:${idx}`;
        outcomes.push(
          makeQuarantine(
            this.sourceCollection,
            syntheticId,
            'MISSING_EMBEDDED_SUBDOCUMENT_ID',
            'EMBEDDED_SUBDOC_ID_MISSING',
            {
              parentAppId: parentIdHex,
              arrayIndex: idx,
              rawAction: String(entry?.action || ''),
            },
          ),
        );
        lastKnownStatus = null;
        continue;
      }

      if (!entryTs) {
        outcomes.push(
          makeQuarantine(
            this.sourceCollection,
            subdocIdHex,
            'INVALID_TIMESTAMP',
            'TIMESTAMP_INVALID',
            { parentAppId: parentIdHex, arrayIndex: idx },
          ),
        );
        lastKnownStatus = null;
        continue;
      }

      const rawAction = typeof entry.action === 'string' ? entry.action.trim() : '';
      const canonicalAction = SUPPORTED_APP_ACTION_MAP[rawAction];
      if (!canonicalAction) {
        outcomes.push(
          makeQuarantine(
            this.sourceCollection,
            subdocIdHex,
            'UNSUPPORTED_LEGACY_ACTION',
            'ACTION_UNSUPPORTED',
            { parentAppId: parentIdHex, rawAction },
          ),
        );
        lastKnownStatus = null;
        continue;
      }

      const actorId = toObjectIdHex(entry.performedBy);
      if (!actorId) {
        outcomes.push(
          makeQuarantine(
            this.sourceCollection,
            subdocIdHex,
            'ACTOR_IDENTITY_UNRESOLVED',
            'ACTOR_MISSING',
            { parentAppId: parentIdHex, action: rawAction },
          ),
        );
        lastKnownStatus = null;
        continue;
      }

      // Reconstruct status transition only from explicit fields or unambiguous immediately preceding status
      const newStatus = entry.newStatus ?? EXPECTED_NEW_STATUS_BY_ACTION[rawAction];
      let oldStatus: PartnerApplicationStatus | null | undefined = entry.previousStatus;

      if (rawAction === 'APPLICATION_SUBMITTED') {
        oldStatus = entry.previousStatus ?? null;
      } else if (!oldStatus && lastKnownStatus) {
        oldStatus = lastKnownStatus;
      }

      if (
        !newStatus ||
        (rawAction !== 'APPLICATION_SUBMITTED' && !oldStatus)
      ) {
        outcomes.push(
          makeQuarantine(
            this.sourceCollection,
            subdocIdHex,
            'HISTORICAL_STATUS_TRANSITION_AMBIGUOUS',
            'STATUS_TRANSITION_AMBIGUOUS',
            {
              parentAppId: parentIdHex,
              action: rawAction,
              hasPreviousStatus: Boolean(entry.previousStatus),
              hasNewStatus: Boolean(entry.newStatus),
            },
          ),
        );
        lastKnownStatus = newStatus ?? null;
        continue;
      }

      const changes: AuditFieldChange[] = [
        {
          field: 'status',
          oldValue: oldStatus ?? null,
          newValue: newStatus,
        },
      ];

      if (rawAction === 'APPLICATION_REJECTED' && entry.refusalReasonCode) {
        changes.push({
          field: 'refusalReasonCode',
          oldValue: null,
          newValue: String(entry.refusalReasonCode).slice(0, 100),
        });
      }

      if (
        rawAction === 'APPLICATION_SUBMITTED' &&
        entry.metadata &&
        typeof (entry.metadata as Record<string, unknown>).previousApplicationId === 'string'
      ) {
        const prevAppId = toObjectIdHex((entry.metadata as Record<string, unknown>).previousApplicationId);
        if (prevAppId) {
          changes.push({
            field: 'previousApplicationId',
            oldValue: null,
            newValue: prevAppId,
          });
        }
      }

      const reason =
        typeof entry.reason === 'string' && entry.reason.trim().length > 0
          ? entry.reason.trim().slice(0, 500)
          : undefined;

      outcomes.push({
        status: 'MAPPED',
        sourceCollection: this.sourceCollection,
        sourceId: subdocIdHex,
        event: {
          action: canonicalAction,
          actor: {
            id: actorId,
            type: 'STAFF',
          },
          target: {
            entityType: 'PARTNER_APPLICATION',
            entityId: parentIdHex,
            label: parentDoc.businessName,
          },
          reason,
          changes,
          timestamp: entryTs,
          source: {
            collection: this.sourceCollection,
            id: subdocIdHex,
          },
        },
      });

      lastKnownStatus = newStatus;
    }

    return outcomes;
  }
}

export const partnerApplicationSourceAdapter = new PartnerApplicationSourceAdapter();
