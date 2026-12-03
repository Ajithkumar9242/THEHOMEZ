import type { AuditAction } from '@thehomez/shared-types';
import {
  CustomerAuditLogModel,
  type ICustomerAuditLogDocument,
} from '../../../../models/customer-audit-log.model.js';
import { projectAllowlistedStateChanges } from '../state-projection.js';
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

const SUPPORTED_CUSTOMER_ACTIONS: ReadonlySet<string> = new Set([
  'CUSTOMER_STATUS_CHANGED',
  'CUSTOMER_B2B_VERIFIED',
  'CUSTOMER_B2B_REVOKED',
]);

export class CustomerAuditSourceAdapter
  implements IHistoricalAuditSourceAdapter<ICustomerAuditLogDocument>
{
  public readonly sourceCollection = 'customer_audit_logs' as const;

  public async fetchBatch(
    cursor: SourceCursor,
    batchSize: number,
    cutoffTimestamp: Date,
  ): Promise<AdapterBatchFetchResult<ICustomerAuditLogDocument>> {
    const filter = buildCompoundCursorFilter(cursor, cutoffTimestamp);
    const items = await CustomerAuditLogModel.find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .limit(batchSize)
      .lean<ICustomerAuditLogDocument[]>();

    const last = items[items.length - 1];
    const nextCursor: SourceCursor = last
      ? {
          timestamp: toValidDate(last.createdAt) ?? cursor.timestamp,
          id: toObjectIdHex(last._id) ?? cursor.id,
        }
      : cursor;

    return { items, nextCursor };
  }

  public mapItem(doc: ICustomerAuditLogDocument): AdapterItemOutcome[] {
    const sourceId = toObjectIdHex(doc._id) ?? String(doc._id || 'UNKNOWN');

    const timestamp = toValidDate(doc.createdAt);
    if (!timestamp) {
      return [
        makeQuarantine(this.sourceCollection, sourceId, 'INVALID_TIMESTAMP', 'TIMESTAMP_INVALID'),
      ];
    }

    if (!doc.action || !SUPPORTED_CUSTOMER_ACTIONS.has(doc.action)) {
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

    const actorId = toObjectIdHex(doc.staffUserId);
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

    const customerId = toObjectIdHex(doc.targetCustomerId);
    if (!customerId) {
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

    const projection = projectAllowlistedStateChanges(
      doc.action,
      doc.previousState,
      doc.newState,
    );
    if (!projection.ok) {
      return [
        makeQuarantine(
          this.sourceCollection,
          sourceId,
          'UNSUPPORTED_OR_SENSITIVE_STATE',
          'STATE_PROJECTION_FAILED',
          {
            action: doc.action,
            reason: projection.reason.slice(0, 200),
            offendingFields: projection.offendingFields.join(',').slice(0, 200),
          },
        ),
      ];
    }

    const staffEmail =
      doc.metadata && typeof doc.metadata.staffEmail === 'string' && doc.metadata.staffEmail.trim()
        ? doc.metadata.staffEmail.trim().toLowerCase()
        : null;

    const reason =
      typeof doc.reason === 'string' && doc.reason.trim().length > 0
        ? doc.reason.trim().slice(0, 500)
        : undefined;

    return [
      {
        status: 'MAPPED',
        sourceCollection: this.sourceCollection,
        sourceId,
        event: {
          action: doc.action as AuditAction,
          actor: {
            id: actorId,
            type: 'STAFF',
            email: staffEmail,
          },
          target: {
            entityType: 'CUSTOMER',
            entityId: customerId,
          },
          reason,
          changes: projection.changes,
          metadata: {
            staffEmail,
            ipAddress:
              doc.metadata && typeof doc.metadata.ipAddress === 'string'
                ? doc.metadata.ipAddress
                : undefined,
            userAgent:
              doc.metadata && typeof doc.metadata.userAgent === 'string'
                ? doc.metadata.userAgent
                : undefined,
            correlationId:
              doc.metadata && typeof doc.metadata.correlationId === 'string'
                ? doc.metadata.correlationId
                : undefined,
          },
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

export const customerAuditSourceAdapter = new CustomerAuditSourceAdapter();
