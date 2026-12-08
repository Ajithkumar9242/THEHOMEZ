import { type ClientSession } from 'mongoose';
import {
  AuditLogModel,
  type IAuditLogDocument,
  APPROVED_AUDIT_ACTIONS,
  APPROVED_ENTITY_TYPES,
  APPROVED_ACTOR_TYPES,
} from '../../models/audit-log.model.js';
import {
  type AuditAction,
  type AuditEntityType,
  type IAuditActor,
  type IAuditTarget,
  type AuditFieldChange,
  type IAuditProvenance,
  type IAuditLogQuery,
  type IAuditLogListResult,
  type AuditLogEntryDTO,
} from '@thehomez/shared-types';
import {
  sanitizeAuditMetadata,
  sanitizeAuditChanges,
} from './audit-redaction.js';

export class AuditServiceError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(message: string, code = 'AUDIT_SERVICE_ERROR', statusCode = 400) {
    super(message);
    this.name = 'AuditServiceError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Strict action-to-entity domain compatibility matrix.
 * Enforces that audit actions are recorded only against compatible entity classifications.
 */
export const ACTION_ENTITY_COMPATIBILITY: Record<AuditAction, readonly AuditEntityType[]> = {
  // Partner Management & Compliance
  PARTNER_STATUS_CHANGED: ['PARTNER'],
  PARTNER_SERVICE_AREAS_ASSIGNED: ['PARTNER'],
  PARTNER_AVAILABILITY_OVERRIDE: ['PARTNER'],
  PARTNER_PROFILE_UPDATED: ['PARTNER'],
  PARTNER_OPERATOR_CREDENTIALS_UPDATED: ['PARTNER'],
  PARTNER_REACTIVATED: ['PARTNER'],
  PARTNER_REACTIVATION_WAIVER_GRANTED: ['PARTNER'],
  PARTNER_DOCUMENT_UPLOADED: ['PARTNER'],
  PARTNER_DOCUMENT_STATUS_CHANGED: ['PARTNER'],
  PARTNER_DOCUMENT_DELETED: ['PARTNER'],
  PARTNER_DOCUMENT_ACCESSED: ['PARTNER'],
  PARTNER_DOCUMENT_MANUAL_SECURITY_OVERRIDE_GRANTED: ['PARTNER'],
  PARTNER_DOCUMENT_SCAN_RESULT_RECORDED: ['PARTNER'],
  PARTNER_DOCUMENT_RETROACTIVE_INFECTION_DETECTED: ['PARTNER'],
  STORAGE_TAG_HEALED: ['SYSTEM_STORAGE', 'PARTNER'],
  STORAGE_CLEANUP_JOB_RETRY_TRIGGERED: ['SYSTEM_STORAGE', 'PARTNER'],

  // Partner Application Lifecycle
  APPLICATION_SUBMITTED: ['PARTNER_APPLICATION'],
  APPLICATION_STATUS_CHANGED: ['PARTNER_APPLICATION'],
  APPLICATION_ASSIGNED: ['PARTNER_APPLICATION'],
  APPLICATION_APPROVED: ['PARTNER_APPLICATION'],
  APPLICATION_REJECTED: ['PARTNER_APPLICATION'],
  APPLICATION_REFUSED: ['PARTNER_APPLICATION'],
  APPLICATION_WITHDRAWN: ['PARTNER_APPLICATION'],

  // Customer & B2B Verification
  CUSTOMER_STATUS_CHANGED: ['CUSTOMER'],
  CUSTOMER_B2B_VERIFIED: ['CUSTOMER'],
  CUSTOMER_B2B_REVOKED: ['CUSTOMER'],

  // Order & Fulfilment Operations
  ORDER_CANCELLED: ['ORDER'],
  PARTNER_REASSIGNED: ['ORDER'],
  FULFILMENT_STATUS_UPDATED: ['ORDER', 'FULFILMENT_UNIT'],
  ORDER_STATUS_UPDATED: ['ORDER'],
  PAYMENT_STATUS_UPDATED: ['ORDER'],

  // Catalog Pricing & Price History
  PRICING_CREATED: ['PRICING'],
  PRICING_UPDATED: ['PRICING'],
  PRICING_DEACTIVATED: ['PRICING'],

  // Partner Product Availability
  PARTNER_AVAILABILITY_UPDATED: ['PARTNER_AVAILABILITY', 'PARTNER'],

  // Service Area & Logistics Configuration (AUD-5 Planned)
  SERVICE_AREA_ACTIVATED: ['SERVICE_AREA'],
  SERVICE_AREA_DEACTIVATED: ['SERVICE_AREA'],
  PRODUCT_PUBLICATION_SCHEDULED: ['PRODUCT'],
  PRODUCT_PUBLICATION_SCHEDULE_UPDATED: ['PRODUCT'],
  PRODUCT_PUBLICATION_SCHEDULE_CANCELLED: ['PRODUCT'],
  PRODUCT_SCHEDULED_PUBLICATION_COMPLETED: ['PRODUCT'],
  // Notification Template Governance
  NOTIFICATION_TEMPLATE_CREATED: ['NOTIFICATION_TEMPLATE'],
  NOTIFICATION_TEMPLATE_UPDATED: ['NOTIFICATION_TEMPLATE'],
};

export interface RecordAuditEventInput {
  action: AuditAction;
  actor: IAuditActor;
  target: IAuditTarget;
  reason?: string;
  changes?: AuditFieldChange[];
  metadata?: Record<string, unknown>;
  timestamp?: Date;
  source?: IAuditProvenance;
}

export interface AuditRecordOptions {
  /**
   * Existing MongoDB ClientSession from the enclosing business mutation.
   * If provided, the audit log write is bound to this exact session ensuring transactional atomicity.
   */
  session?: ClientSession;
}

export class AuditLogService {
  /**
   * Centralized canonical audit emission method.
   *
   * Enforces:
   * 1. Action and entity domain validation.
   * 2. Action/entity compatibility matching.
   * 3. Actor identity and ObjectId structure validation.
   * 4. Allowlist-based PII and security metadata redaction.
   * 5. Bounded field-level changes inspection.
   * 6. Atomic participation in the parent MongoDB transaction session (BR-018).
   */
  public static async recordEvent(
    input: RecordAuditEventInput,
    options?: AuditRecordOptions,
  ): Promise<IAuditLogDocument> {
    // 1. Validate action code
    if (!APPROVED_AUDIT_ACTIONS.includes(input.action)) {
      throw new AuditServiceError(
        `Unsupported audit action: "${input.action}"`,
        'INVALID_AUDIT_ACTION',
        400,
      );
    }

    // 2. Validate target entity type
    if (!APPROVED_ENTITY_TYPES.includes(input.target.entityType)) {
      throw new AuditServiceError(
        `Unsupported entity type: "${input.target.entityType}"`,
        'INVALID_ENTITY_TYPE',
        400,
      );
    }

    // 3. Verify action/entity compatibility
    const compatibleEntities = ACTION_ENTITY_COMPATIBILITY[input.action];
    if (compatibleEntities && !compatibleEntities.includes(input.target.entityType)) {
      throw new AuditServiceError(
        `Action "${input.action}" is incompatible with target entityType "${input.target.entityType}". Expected one of: ${compatibleEntities.join(', ')}`,
        'INCOMPATIBLE_ACTION_ENTITY',
        400,
      );
    }

    // 4. Validate actor
    if (!APPROVED_ACTOR_TYPES.includes(input.actor.type)) {
      throw new AuditServiceError(
        `Invalid actor type: "${input.actor.type}"`,
        'INVALID_ACTOR_TYPE',
        400,
      );
    }

    if (input.actor.type !== 'SYSTEM' && input.actor.id) {
      if (!/^[0-9a-fA-F]{24}$/.test(input.actor.id)) {
        throw new AuditServiceError(
          `Actor ID must be a valid 24-character hexadecimal ObjectId string, received: "${input.actor.id}"`,
          'INVALID_ACTOR_ID',
          400,
        );
      }
    }

    // 5. Validate target IDs
    if (input.target.entityId && !/^[0-9a-fA-F]{24}$/.test(input.target.entityId)) {
      throw new AuditServiceError(
        `Target entityId must be a valid 24-character hexadecimal ObjectId string, received: "${input.target.entityId}"`,
        'INVALID_TARGET_ENTITY_ID',
        400,
      );
    }

    if (input.target.parentEntityId && !/^[0-9a-fA-F]{24}$/.test(input.target.parentEntityId)) {
      throw new AuditServiceError(
        `Target parentEntityId must be a valid 24-character hexadecimal ObjectId string, received: "${input.target.parentEntityId}"`,
        'INVALID_TARGET_PARENT_ENTITY_ID',
        400,
      );
    }

    // 6. Validate reason length
    const trimmedReason = input.reason?.trim();
    if (trimmedReason && trimmedReason.length > 500) {
      throw new AuditServiceError(
        'Audit reason cannot exceed 500 characters',
        'AUDIT_REASON_TOO_LONG',
        400,
      );
    }

    // 7. Sanitize and redact metadata (PII allowlist pipeline)
    const sanitizedMetadata = sanitizeAuditMetadata(input.metadata);

    // 8. Sanitize changes
    const sanitizedChanges = sanitizeAuditChanges(input.changes);

    // 9. Preserve canonical timestamp
    const canonicalTimestamp = input.timestamp instanceof Date && !isNaN(input.timestamp.getTime())
      ? input.timestamp
      : new Date();

    // 10. Construct canonical document
    const auditDoc = new AuditLogModel({
      timestamp: canonicalTimestamp,
      action: input.action,
      actor: {
        id: input.actor.id ?? null,
        type: input.actor.type,
        role: input.actor.role ?? undefined,
        email: input.actor.email ?? null,
        name: input.actor.name ?? null,
      },
      target: {
        entityType: input.target.entityType,
        entityId: input.target.entityId ?? null,
        parentEntityType: input.target.parentEntityType ?? undefined,
        parentEntityId: input.target.parentEntityId ?? null,
        label: input.target.label ?? undefined,
      },
      reason: trimmedReason || undefined,
      changes: sanitizedChanges,
      metadata: sanitizedMetadata,
      source: input.source
        ? {
            collection: input.source.collection,
            id: input.source.id,
          }
        : undefined,
    });

    // 11. Transactional write propagation (BR-018)
    // When session is supplied, write strictly within that session.
    // If the audit write fails, it throws immediately to ensure the parent mutation rolls back.
    if (options?.session) {
      await auditDoc.save({ session: options.session });
    } else {
      await auditDoc.save();
    }

    return auditDoc;
  }

  public static toDto(doc: IAuditLogDocument): AuditLogEntryDTO {
    return {
      id: doc._id.toString(),
      timestamp: doc.timestamp.toISOString(),
      action: doc.action,
      actor: {
        id: doc.actor.id ?? null,
        type: doc.actor.type,
        role: doc.actor.role,
        email: doc.actor.email ?? null,
        name: doc.actor.name ?? null,
      },
      target: {
        entityType: doc.target.entityType,
        entityId: doc.target.entityId ?? null,
        parentEntityType: doc.target.parentEntityType,
        parentEntityId: doc.target.parentEntityId ?? null,
        label: doc.target.label,
      },
      reason: doc.reason,
      changes: doc.changes?.map((c) => ({
        field: c.field,
        oldValue: c.oldValue,
        newValue: c.newValue,
      })),
      metadata: doc.metadata
        ? {
            ipAddress: doc.metadata.ipAddress ?? null,
            userAgent: doc.metadata.userAgent ?? null,
            correlationId: doc.metadata.correlationId ?? null,
            channel: doc.metadata.channel ?? null,
          }
        : undefined,
      source: doc.source ? { collection: doc.source.collection, id: doc.source.id } : undefined,
      createdAt: (doc.createdAt ?? doc.timestamp).toISOString(),
    };
  }

  /**
   * Searches and paginates immutable audit log records (FR-SET-004).
   */
  public static async queryAuditLogs(query: IAuditLogQuery): Promise<IAuditLogListResult> {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.max(1, Math.min(100, Number(query.limit ?? 25)));
    const skip = (page - 1) * limit;
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;

    const filter: Record<string, unknown> = {};
    if (query.action) filter.action = query.action;
    if (query.entityType) filter['target.entityType'] = query.entityType;
    if (query.entityId) filter['target.entityId'] = query.entityId.trim();
    if (query.actorType) filter['actor.type'] = query.actorType;
    if (query.actorId) filter['actor.id'] = query.actorId.trim();

    if (query.startDate || query.endDate) {
      const range: Record<string, Date> = {};
      if (query.startDate) {
        const start = new Date(query.startDate);
        if (Number.isNaN(start.getTime())) {
          throw new AuditServiceError('Invalid startDate filter', 'INVALID_DATE_FILTER', 400);
        }
        range.$gte = start;
      }
      if (query.endDate) {
        const end = new Date(query.endDate);
        if (Number.isNaN(end.getTime())) {
          throw new AuditServiceError('Invalid endDate filter', 'INVALID_DATE_FILTER', 400);
        }
        range.$lte = end;
      }
      filter.timestamp = range;
    }

    if (query.search && query.search.trim().length > 0) {
      const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      filter.$or = [
        { action: regex },
        { 'actor.email': regex },
        { 'actor.name': regex },
        { 'actor.id': regex },
        { 'target.label': regex },
        { 'target.entityId': regex },
        { reason: regex },
      ];
    }

    const [docs, total] = await Promise.all([
      AuditLogModel.find(filter)
        .sort({ timestamp: sortDir, _id: sortDir })
        .skip(skip)
        .limit(limit),
      AuditLogModel.countDocuments(filter),
    ]);

    return {
      items: docs.map((d) => AuditLogService.toDto(d)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }
}
