import mongoose, { Schema, type Document, type Model } from 'mongoose';
import {
  type AuditAction,
  type AuditEntityType,
  type AuditActorType,
  type AuditActorRole,
  type AuditProvenanceSourceCollection,
  type AuditChangeValue,
} from '@thehomez/shared-types';

export const APPROVED_AUDIT_ACTIONS: readonly AuditAction[] = [
  // Partner Management & Compliance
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
  'STORAGE_TAG_HEALED',
  'STORAGE_CLEANUP_JOB_RETRY_TRIGGERED',
  // Partner Application Lifecycle
  'APPLICATION_SUBMITTED',
  'APPLICATION_STATUS_CHANGED',
  'APPLICATION_ASSIGNED',
  'APPLICATION_APPROVED',
  'APPLICATION_REJECTED',
  'APPLICATION_REFUSED',
  'APPLICATION_WITHDRAWN',
  // Customer & B2B Verification
  'CUSTOMER_STATUS_CHANGED',
  'CUSTOMER_B2B_VERIFIED',
  'CUSTOMER_B2B_REVOKED',
  // Order & Fulfilment Operations
  'ORDER_CANCELLED',
  'PARTNER_REASSIGNED',
  'FULFILMENT_STATUS_UPDATED',
  'ORDER_STATUS_UPDATED',
  'PAYMENT_STATUS_UPDATED',
  // Catalog Pricing & Price History
  'PRICING_CREATED',
  'PRICING_UPDATED',
  'PRICING_DEACTIVATED',
  // Partner Product Availability
  'PARTNER_AVAILABILITY_UPDATED',
  // Service Area & Logistics Configuration (AUD-5 Planned)
  'SERVICE_AREA_ACTIVATED',
  'SERVICE_AREA_DEACTIVATED',
  'PRODUCT_PUBLICATION_SCHEDULED',
  'PRODUCT_PUBLICATION_SCHEDULE_UPDATED',
  'PRODUCT_PUBLICATION_SCHEDULE_CANCELLED',
  'PRODUCT_SCHEDULED_PUBLICATION_COMPLETED',
  // Notification Template Governance (FR-NOTIF-003 / FR-ADM-008)
  'NOTIFICATION_TEMPLATE_CREATED',
  'NOTIFICATION_TEMPLATE_UPDATED',
] as const;

export const APPROVED_ENTITY_TYPES: readonly AuditEntityType[] = [
  'PARTNER',
  'PARTNER_APPLICATION',
  'CUSTOMER',
  'ORDER',
  'FULFILMENT_UNIT',
  'PRICING',
  'PARTNER_AVAILABILITY',
  'SERVICE_AREA',
  'SYSTEM_STORAGE',
  'PRODUCT',
  'NOTIFICATION_TEMPLATE',
] as const;

export const APPROVED_ACTOR_TYPES: readonly AuditActorType[] = [
  'STAFF',
  'PARTNER',
  'CUSTOMER',
  'SYSTEM',
] as const;

export const APPROVED_PROVENANCE_COLLECTIONS: readonly AuditProvenanceSourceCollection[] = [
  'partner_audit_logs',
  'customer_audit_logs',
  'order_audit_logs',
  'price_history',
  'partner_availability_history',
  'partner_applications.auditHistory',
] as const;

/**
 * Custom Mongoose SchemaType enforcing bounded scalar and flat structured audit changes.
 * Strictly prevents arbitrary nested JSON or unbounded objects without using Schema.Types.Mixed.
 */
export class BoundedAuditChangeValue extends mongoose.SchemaType {
  constructor(key: string, options: Record<string, unknown>) {
    super(key, options, 'BoundedAuditChangeValue');
  }

  cast(val: unknown): AuditChangeValue {
    if (val === null || val === undefined) {
      return null;
    }
    if (typeof val === 'string') {
      if (val.length > 1024) {
        throw new Error('Audit scalar string exceeds maximum limit of 1024 characters');
      }
      return val;
    }
    if (typeof val === 'number') {
      if (!Number.isFinite(val)) {
        throw new Error('Audit scalar number must be finite');
      }
      return val;
    }
    if (typeof val === 'boolean') {
      return val;
    }
    if (Array.isArray(val)) {
      if (val.length > 50) {
        throw new Error('Audit array exceeds maximum limit of 50 items');
      }
      for (let i = 0; i < val.length; i++) {
        const item = val[i];
        if (
          item === null ||
          typeof item === 'string' ||
          typeof item === 'number' ||
          typeof item === 'boolean'
        ) {
          if (typeof item === 'string' && item.length > 1024) {
            throw new Error(`Audit array item at index ${i} exceeds maximum limit of 1024 characters`);
          }
          if (typeof item === 'number' && !Number.isFinite(item)) {
            throw new Error(`Audit array item at index ${i} must be a finite number`);
          }
          continue;
        }
        if (typeof item === 'object') {
          if (Array.isArray(item)) {
            throw new Error(`Audit array item at index ${i} cannot contain nested arrays`);
          }
          const keys = Object.keys(item);
          if (keys.length > 20) {
            throw new Error(`Structured tier item at index ${i} exceeds maximum limit of 20 keys`);
          }
          for (const k of keys) {
            if (k.length > 64) {
              throw new Error(`Structured tier key "${k}" exceeds maximum length of 64 characters`);
            }
            const nestedVal = (item as Record<string, unknown>)[k];
            if (nestedVal === null || nestedVal === undefined) continue;
            if (typeof nestedVal === 'string') {
              if (nestedVal.length > 1024) {
                throw new Error(
                  `Structured tier value for "${k}" exceeds maximum limit of 1024 characters`,
                );
              }
            } else if (typeof nestedVal === 'number') {
              if (!Number.isFinite(nestedVal)) {
                throw new Error(`Structured tier value for "${k}" must be a finite number`);
              }
            } else if (typeof nestedVal === 'boolean') {
              continue;
            } else {
              throw new Error(
                `Structured tier field "${k}" contains nested object or array, violating maximum depth of 1`,
              );
            }
          }
          continue;
        }
        throw new Error(`Audit array item at index ${i} has unsupported value type`);
      }
      return val as AuditChangeValue;
    }
    throw new Error(
      'Audit change value must be a scalar, array of scalars, or array of flat structured tiers',
    );
  }
}

// Register custom schema type on mongoose.Schema.Types
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(mongoose.Schema.Types as any).BoundedAuditChangeValue = BoundedAuditChangeValue;

export interface IAuditActorDocument {
  id: string | null;
  type: AuditActorType;
  role?: AuditActorRole | string;
  email?: string | null;
  name?: string | null;
}

export interface IAuditTargetDocument {
  entityType: AuditEntityType;
  entityId: string | null;
  parentEntityType?: AuditEntityType;
  parentEntityId?: string | null;
  label?: string;
}

export interface IAuditFieldChangeDocument {
  field: string;
  oldValue: AuditChangeValue;
  newValue: AuditChangeValue;
}

export interface IAuditMetadataDocument {
  ipAddress?: string | null;
  userAgent?: string | null;
  correlationId?: string | null;
  channel?: string | null;
}

export interface IAuditProvenanceDocument {
  collection: AuditProvenanceSourceCollection | string;
  id: string;
}

export interface IAuditLogDocument extends Document {
  timestamp: Date;
  action: AuditAction;
  actor: IAuditActorDocument;
  target: IAuditTargetDocument;
  reason?: string;
  changes?: IAuditFieldChangeDocument[];
  metadata?: IAuditMetadataDocument;
  source?: IAuditProvenanceDocument;
  createdAt: Date;
}

const auditFieldChangeSchema = new Schema<IAuditFieldChangeDocument>(
  {
    field: {
      type: String,
      required: [true, 'Change field name is required'],
      trim: true,
      maxlength: [128, 'Change field name cannot exceed 128 characters'],
      validate: {
        validator: (v: string) => /^[a-zA-Z0-9_.[\]-]+$/.test(v),
        message: 'Change field name must contain only alphanumeric characters, dots, brackets, and hyphens',
      },
    },
    oldValue: {
      type: BoundedAuditChangeValue,
      required: false,
      default: null,
    },
    newValue: {
      type: BoundedAuditChangeValue,
      required: false,
      default: null,
    },
  },
  { _id: false },
);

const auditProvenanceSchema = new Schema<IAuditProvenanceDocument>(
  {
    collection: {
      type: String,
      required: [true, 'source.collection is required when provenance is provided'],
      trim: true,
      enum: {
        values: [...APPROVED_PROVENANCE_COLLECTIONS],
        message: 'source.collection must be one of the six verified historical sources',
      },
    },
    id: {
      type: String,
      required: [true, 'source.id is required when provenance is provided'],
      trim: true,
      validate: {
        validator: (v: string) => /^[0-9a-fA-F]{24}$/.test(v),
        message: 'source.id must be a 24-character hexadecimal ObjectId string',
      },
    },
  },
  { _id: false, suppressReservedKeysWarning: true },
);

const auditLogSchema = new Schema<IAuditLogDocument>(
  {
    timestamp: {
      type: Date,
      required: [true, 'timestamp is required'],
      default: Date.now,
      validate: {
        validator: (v: unknown) => v instanceof Date && !isNaN(v.getTime()),
        message: 'timestamp must be a valid Date object',
      },
    },
    action: {
      type: String,
      required: [true, 'action is required'],
      enum: {
        values: [...APPROVED_AUDIT_ACTIONS],
        message: 'action must be an approved audit action code',
      },
      index: true,
    },
    actor: {
      id: {
        type: String,
        default: null,
        validate: {
          validator: function (this: IAuditLogDocument, v: string | null): boolean {
            if (v === null || v === undefined) return true;
            if (this?.actor?.type === 'SYSTEM') {
              return /^[0-9a-fA-F]{24}$/.test(v) || /^[a-zA-Z0-9_-]{1,64}$/.test(v);
            }
            return /^[0-9a-fA-F]{24}$/.test(v);
          },
          message: 'actor.id must be a 24-character hex ObjectId string or valid system slug',
        },
      },
      type: {
        type: String,
        required: [true, 'actor.type is required'],
        enum: {
          values: [...APPROVED_ACTOR_TYPES],
          message: 'actor.type must be one of STAFF, PARTNER, CUSTOMER, or SYSTEM',
        },
      },
      role: {
        type: String,
        default: undefined,
        trim: true,
        maxlength: [64, 'actor.role cannot exceed 64 characters'],
      },
      email: {
        type: String,
        default: null,
        trim: true,
        lowercase: true,
        maxlength: [255, 'actor.email cannot exceed 255 characters'],
      },
      name: {
        type: String,
        default: null,
        trim: true,
        maxlength: [255, 'actor.name cannot exceed 255 characters'],
      },
    },
    target: {
      entityType: {
        type: String,
        required: [true, 'target.entityType is required'],
        enum: {
          values: [...APPROVED_ENTITY_TYPES],
          message: 'target.entityType must be an approved entity type',
        },
      },
      entityId: {
        type: String,
        default: null,
        validate: {
          validator: (v: string | null) => {
            if (v === null || v === undefined) return true;
            return /^[0-9a-fA-F]{24}$/.test(v);
          },
          message: 'target.entityId must be a 24-character hexadecimal ObjectId string or null',
        },
      },
      parentEntityType: {
        type: String,
        default: undefined,
        enum: {
          values: [...APPROVED_ENTITY_TYPES],
          message: 'target.parentEntityType must be an approved entity type',
        },
      },
      parentEntityId: {
        type: String,
        default: null,
        validate: {
          validator: (v: string | null) => {
            if (v === null || v === undefined) return true;
            return /^[0-9a-fA-F]{24}$/.test(v);
          },
          message: 'target.parentEntityId must be a 24-character hexadecimal ObjectId string or null',
        },
      },
      label: {
        type: String,
        default: undefined,
        trim: true,
        maxlength: [255, 'target.label cannot exceed 255 characters'],
      },
    },
    reason: {
      type: String,
      default: undefined,
      trim: true,
      maxlength: [500, 'reason cannot exceed 500 characters'],
    },
    changes: {
      type: [auditFieldChangeSchema],
      default: undefined,
      validate: [
        {
          validator: (val: unknown) => {
            if (!val || !Array.isArray(val)) return true;
            return val.length <= 50;
          },
          message: 'changes array cannot exceed 50 field modifications',
        },
        {
          validator: (val: unknown) => {
            if (!val || !Array.isArray(val)) return true;
            try {
              return JSON.stringify(val).length <= 32768;
            } catch {
              return false;
            }
          },
          message: 'Total serialized audit changes payload cannot exceed 32 KB',
        },
      ],
    },
    metadata: {
      ipAddress: {
        type: String,
        default: null,
        trim: true,
        maxlength: [100, 'metadata.ipAddress cannot exceed 100 characters'],
      },
      userAgent: {
        type: String,
        default: null,
        trim: true,
        maxlength: [500, 'metadata.userAgent cannot exceed 500 characters'],
      },
      correlationId: {
        type: String,
        default: null,
        trim: true,
        maxlength: [100, 'metadata.correlationId cannot exceed 100 characters'],
      },
      channel: {
        type: String,
        default: null,
        trim: true,
        maxlength: [50, 'metadata.channel cannot exceed 50 characters'],
      },
    },
    source: {
      type: auditProvenanceSchema,
      required: false,
      default: undefined,
      validate: {
        validator: function (val: unknown) {
          if (!val) return true;
          const p = val as { collection?: string; id?: string };
          return (
            typeof p.collection === 'string' &&
            p.collection.trim().length > 0 &&
            typeof p.id === 'string' &&
            p.id.trim().length > 0
          );
        },
        message: 'Migration provenance requires both collection and id to be present',
      },
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'audit_logs',
    autoIndex: true,
  },
);

/**
 * Partial Unique Index for Migration Provenance:
 * Enforces uniqueness strictly when BOTH source.collection and source.id exist and are strings.
 * Runtime events (where source is omitted) never enter this index, eliminating collision risks.
 */
auditLogSchema.index(
  { 'source.collection': 1, 'source.id': 1 },
  {
    unique: true,
    partialFilterExpression: {
      'source.collection': { $type: 'string' },
      'source.id': { $type: 'string' },
    },
    name: 'uniq_audit_source_provenance',
    background: true,
  },
);

/**
 * Standard Query Indexes aligned on canonical `timestamp`:
 */
auditLogSchema.index(
  { 'target.entityType': 1, 'target.entityId': 1, timestamp: -1 },
  { name: 'idx_audit_logs_target_time' },
);

auditLogSchema.index(
  { action: 1, timestamp: -1 },
  { name: 'idx_audit_logs_action_time' },
);

auditLogSchema.index(
  { 'actor.id': 1, timestamp: -1 },
  { name: 'idx_audit_logs_actor_time' },
);

auditLogSchema.index(
  { timestamp: -1 },
  { name: 'idx_audit_logs_timestamp_desc' },
);

/**
 * IMMUTABILITY GUARANTEES:
 * Audit log records represent an append-only compliance ledger.
 * Application-level Mongoose middleware blocks document and query level mutations (update/delete).
 * Note: These application hooks provide defense-in-depth within Node.js, but do not replace
 * database-level privileges (e.g. read/insert least-privilege database user).
 */
auditLogSchema.pre('save', function (next) {
  if (!this.isNew) {
    return next(new Error('AUDIT_LOG_IMMUTABLE: Audit log records cannot be modified'));
  }
  next();
});

const blockMutation = function (this: unknown, next: (err?: Error) => void) {
  next(new Error('AUDIT_LOG_IMMUTABLE: Audit log records cannot be modified or deleted'));
};

auditLogSchema.pre('updateOne', blockMutation);
auditLogSchema.pre('updateMany', blockMutation);
auditLogSchema.pre('findOneAndUpdate', blockMutation);
auditLogSchema.pre('replaceOne', blockMutation);
auditLogSchema.pre('deleteOne', blockMutation);
auditLogSchema.pre('deleteMany', blockMutation);
auditLogSchema.pre('findOneAndDelete', blockMutation);
auditLogSchema.pre('findOneAndReplace', blockMutation);

export const AuditLogModel: Model<IAuditLogDocument> =
  mongoose.models.AuditLog ||
  mongoose.model<IAuditLogDocument>('AuditLog', auditLogSchema);

// Intercept Model.bulkWrite to block update/delete/replace operations
const originalBulkWrite = AuditLogModel.bulkWrite.bind(AuditLogModel);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
AuditLogModel.bulkWrite = function (ops: any[], options?: any) {
  if (Array.isArray(ops)) {
    for (const op of ops) {
      if (op.updateOne || op.updateMany || op.deleteOne || op.deleteMany || op.replaceOne) {
        throw new Error(
          'AUDIT_LOG_IMMUTABLE: Audit log records cannot be modified or deleted via bulkWrite',
        );
      }
    }
  }
  return originalBulkWrite(ops, options);
} as typeof AuditLogModel.bulkWrite;

// Intercept Model.bulkSave to block modifying existing records
const originalBulkSave = AuditLogModel.bulkSave.bind(AuditLogModel);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
AuditLogModel.bulkSave = function (docs: any[], options?: any) {
  if (Array.isArray(docs)) {
    for (const doc of docs) {
      if (doc && !doc.isNew) {
        throw new Error(
          'AUDIT_LOG_IMMUTABLE: Audit log records cannot be modified via bulkSave',
        );
      }
    }
  }
  return originalBulkSave(docs, options);
} as typeof AuditLogModel.bulkSave;
