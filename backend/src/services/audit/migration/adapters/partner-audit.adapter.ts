import type { AuditAction } from '@thehomez/shared-types';
import {
  PartnerAuditLogModel,
  type IPartnerAuditLogDocument,
} from '../../../../models/partner-audit-log.model.js';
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

const SUPPORTED_PARTNER_ACTIONS: ReadonlySet<string> = new Set([
  'PARTNER_STATUS_CHANGED',
  'PARTNER_SERVICE_AREAS_ASSIGNED',
  'PARTNER_AVAILABILITY_OVERRIDE',
  'PARTNER_PROFILE_UPDATED',
  'PARTNER_OPERATOR_CREDENTIALS_UPDATED',
  'PARTNER_REACTIVATED',
  'PARTNER_REACTIVATION_WAIVER_GRANTED',
  'PARTNER_DOCUMENT_UPLOADED',
  'PARTNER_DOCUMENT_STATUS_CHANGED',
  'PARTNER_DOCUMENT_DELETED',
  'PARTNER_DOCUMENT_ACCESSED',
  'PARTNER_DOCUMENT_MANUAL_SECURITY_OVERRIDE_GRANTED',
  'PARTNER_DOCUMENT_SCAN_RESULT_RECORDED',
  'PARTNER_DOCUMENT_RETROACTIVE_INFECTION_DETECTED',
  'STORAGE_CLEANUP_JOB_RETRY_TRIGGERED',
]);

const ALLOW_EMPTY_CHANGE_ACTIONS: ReadonlySet<string> = new Set([
  'PARTNER_DOCUMENT_ACCESSED',
  'PARTNER_DOCUMENT_UPLOADED',
]);

export class PartnerAuditSourceAdapter
  implements IHistoricalAuditSourceAdapter<IPartnerAuditLogDocument>
{
  public readonly sourceCollection = 'partner_audit_logs' as const;

  public async fetchBatch(
    cursor: SourceCursor,
    batchSize: number,
    cutoffTimestamp: Date,
  ): Promise<AdapterBatchFetchResult<IPartnerAuditLogDocument>> {
    const filter = buildCompoundCursorFilter(cursor, cutoffTimestamp);
    const items = await PartnerAuditLogModel.find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .limit(batchSize)
      .lean<IPartnerAuditLogDocument[]>();

    const last = items[items.length - 1];
    const nextCursor: SourceCursor = last
      ? {
          timestamp: toValidDate(last.createdAt) ?? cursor.timestamp,
          id: toObjectIdHex(last._id) ?? cursor.id,
        }
      : cursor;

    return { items, nextCursor };
  }

  public mapItem(doc: IPartnerAuditLogDocument): AdapterItemOutcome[] {
    const sourceId = toObjectIdHex(doc._id) ?? String(doc._id || 'UNKNOWN');

    const timestamp = toValidDate(doc.createdAt);
    if (!timestamp) {
      return [
        makeQuarantine(this.sourceCollection, sourceId, 'INVALID_TIMESTAMP', 'TIMESTAMP_INVALID', {
          rawAction: String(doc.action || ''),
        }),
      ];
    }

    if (!doc.action || !SUPPORTED_PARTNER_ACTIONS.has(doc.action)) {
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

    const partnerIdHex = toObjectIdHex(doc.partnerId);
    let target: {
      entityType: 'PARTNER' | 'SYSTEM_STORAGE';
      entityId: string;
      parentEntityType?: 'PARTNER';
      parentEntityId?: string;
    };

    if (doc.action === 'STORAGE_CLEANUP_JOB_RETRY_TRIGGERED') {
      const rawJobId =
        doc.newState && typeof doc.newState === 'object'
          ? (doc.newState as Record<string, unknown>).jobId
          : undefined;
      const jobIdHex = toObjectIdHex(rawJobId);
      if (!jobIdHex) {
        return [
          makeQuarantine(
            this.sourceCollection,
            sourceId,
            'MISSING_TARGET_ENTITY',
            'TARGET_MISSING',
            { action: doc.action, hasPartnerId: Boolean(partnerIdHex) },
          ),
        ];
      }
      target = {
        entityType: 'SYSTEM_STORAGE',
        entityId: jobIdHex,
        ...(partnerIdHex ? { parentEntityType: 'PARTNER', parentEntityId: partnerIdHex } : {}),
      };
    } else {
      if (!partnerIdHex) {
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
      target = {
        entityType: 'PARTNER',
        entityId: partnerIdHex,
      };
    }

    const projection = projectAllowlistedStateChanges(
      doc.action,
      doc.previousState,
      doc.newState,
      { allowEmptyChanges: ALLOW_EMPTY_CHANGE_ACTIONS.has(doc.action) },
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
          target,
          reason,
          changes: projection.changes,
          metadata: {
            staffEmail,
            ipAddress: doc.metadata?.ipAddress ?? undefined,
            userAgent: doc.metadata?.userAgent ?? undefined,
            correlationId: doc.metadata?.correlationId ?? undefined,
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

export const partnerAuditSourceAdapter = new PartnerAuditSourceAdapter();
