import type { AuditAction, AuditActorType } from '@thehomez/shared-types';
import {
  OrderAuditLogModel,
  type IOrderAuditLogDocument,
} from '../../../../models/order-audit-log.model.js';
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

const SUPPORTED_ORDER_ACTIONS: ReadonlySet<string> = new Set([
  'ORDER_CANCELLED',
  'PARTNER_REASSIGNED',
  'FULFILMENT_STATUS_UPDATED',
  'ORDER_STATUS_UPDATED',
  'PAYMENT_STATUS_UPDATED',
]);

/**
 * Explicit verified actorRole -> AuditActorType mapping.
 * No default fallback (`else STAFF`) is permitted: unknown or custom roles are quarantined.
 */
const VERIFIED_ORDER_ROLE_TO_ACTOR_TYPE: Record<string, AuditActorType> = {
  SUPER_ADMIN: 'STAFF',
  OPS_MANAGER: 'STAFF',
  CATALOG_MANAGER: 'STAFF',
  PARTNER_MANAGER: 'STAFF',
  FINANCE_OFFICER: 'STAFF',
  SUPPORT: 'STAFF',
  ADMIN: 'STAFF',
  STAFF: 'STAFF',
  PARTNER_OPERATOR: 'PARTNER',
  CUSTOMER: 'CUSTOMER',
  SYSTEM: 'SYSTEM',
};

export class OrderAuditSourceAdapter
  implements IHistoricalAuditSourceAdapter<IOrderAuditLogDocument>
{
  public readonly sourceCollection = 'order_audit_logs' as const;

  public async fetchBatch(
    cursor: SourceCursor,
    batchSize: number,
    cutoffTimestamp: Date,
  ): Promise<AdapterBatchFetchResult<IOrderAuditLogDocument>> {
    const filter = buildCompoundCursorFilter(cursor, cutoffTimestamp);
    const items = await OrderAuditLogModel.find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .limit(batchSize)
      .lean<IOrderAuditLogDocument[]>();

    const last = items[items.length - 1];
    const nextCursor: SourceCursor = last
      ? {
          timestamp: toValidDate(last.createdAt) ?? cursor.timestamp,
          id: toObjectIdHex(last._id) ?? cursor.id,
        }
      : cursor;

    return { items, nextCursor };
  }

  public mapItem(doc: IOrderAuditLogDocument): AdapterItemOutcome[] {
    const sourceId = toObjectIdHex(doc._id) ?? String(doc._id || 'UNKNOWN');

    const timestamp = toValidDate(doc.createdAt);
    if (!timestamp) {
      return [
        makeQuarantine(this.sourceCollection, sourceId, 'INVALID_TIMESTAMP', 'TIMESTAMP_INVALID'),
      ];
    }

    if (!doc.action || !SUPPORTED_ORDER_ACTIONS.has(doc.action)) {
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

    const actorId = toObjectIdHex(doc.actorId);
    const rawRole = typeof doc.actorRole === 'string' ? doc.actorRole.trim() : '';
    const mappedActorType = VERIFIED_ORDER_ROLE_TO_ACTOR_TYPE[rawRole];
    if (!actorId || !mappedActorType) {
      return [
        makeQuarantine(
          this.sourceCollection,
          sourceId,
          'ACTOR_IDENTITY_UNRESOLVED',
          'ACTOR_ROLE_OR_ID_UNRESOLVED',
          { action: doc.action, rawActorRole: rawRole, hasActorId: Boolean(actorId) },
        ),
      ];
    }

    const orderIdHex = toObjectIdHex(doc.orderId);
    if (!orderIdHex) {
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

    let target: {
      entityType: 'ORDER' | 'FULFILMENT_UNIT';
      entityId: string;
      parentEntityType?: 'ORDER';
      parentEntityId?: string;
    };

    if (doc.action === 'FULFILMENT_STATUS_UPDATED') {
      const unitIdHex = toObjectIdHex(doc.fulfilmentUnitId);
      if (!unitIdHex) {
        return [
          makeQuarantine(
            this.sourceCollection,
            sourceId,
            'MISSING_TARGET_ENTITY',
            'FULFILMENT_UNIT_ID_MISSING',
            { action: doc.action, orderId: orderIdHex },
          ),
        ];
      }
      target = {
        entityType: 'FULFILMENT_UNIT',
        entityId: unitIdHex,
        parentEntityType: 'ORDER',
        parentEntityId: orderIdHex,
      };
    } else {
      target = {
        entityType: 'ORDER',
        entityId: orderIdHex,
      };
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

    const actorEmail =
      typeof doc.actorEmail === 'string' && doc.actorEmail.includes('@')
        ? doc.actorEmail.trim().toLowerCase()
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
            type: mappedActorType,
            role: rawRole,
            email: actorEmail,
          },
          target,
          reason,
          changes: projection.changes,
          metadata: {
            ipAddress: doc.ipAddress ?? undefined,
            userAgent: doc.userAgent ?? undefined,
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

export const orderAuditSourceAdapter = new OrderAuditSourceAdapter();
