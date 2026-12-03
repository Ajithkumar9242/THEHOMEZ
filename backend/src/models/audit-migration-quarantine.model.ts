import mongoose, { Schema, type Document, type Model } from 'mongoose';
import { type AuditProvenanceSourceCollection, type AuditScalarValue } from '@thehomez/shared-types';
import { APPROVED_PROVENANCE_COLLECTIONS } from './audit-log.model.js';

export const QUARANTINE_REASON_CODES = [
  'ACTOR_IDENTITY_UNRESOLVED',
  'HISTORICAL_STATUS_TRANSITION_AMBIGUOUS',
  'MISSING_EMBEDDED_SUBDOCUMENT_ID',
  'MISSING_TARGET_ENTITY',
  'UNSUPPORTED_LEGACY_ACTION',
  'UNSUPPORTED_OR_SENSITIVE_STATE',
  'PROVENANCE_INTEGRITY_ANOMALY',
  'INVALID_TIMESTAMP',
] as const;

export type QuarantineReasonCode = (typeof QUARANTINE_REASON_CODES)[number];

export interface IAuditMigrationQuarantineDocument extends Document {
  sourceCollection: AuditProvenanceSourceCollection;
  sourceId: string;
  reasonCode: QuarantineReasonCode;
  failureCategory: string;
  runId: string;
  detectedAt: Date;
  diagnostics: Record<string, AuditScalarValue>;
  createdAt: Date;
  updatedAt: Date;
}

const auditMigrationQuarantineSchema = new Schema<IAuditMigrationQuarantineDocument>(
  {
    sourceCollection: {
      type: String,
      required: [true, 'sourceCollection is required'],
      enum: [...APPROVED_PROVENANCE_COLLECTIONS],
    },
    sourceId: {
      type: String,
      required: [true, 'sourceId is required'],
      trim: true,
      maxlength: [128, 'sourceId cannot exceed 128 characters'],
    },
    reasonCode: {
      type: String,
      required: [true, 'reasonCode is required'],
      enum: [...QUARANTINE_REASON_CODES],
      index: true,
    },
    failureCategory: {
      type: String,
      required: [true, 'failureCategory is required'],
      trim: true,
      maxlength: [64, 'failureCategory cannot exceed 64 characters'],
    },
    runId: {
      type: String,
      required: [true, 'runId is required'],
      trim: true,
      maxlength: [128, 'runId cannot exceed 128 characters'],
    },
    detectedAt: {
      type: Date,
      required: [true, 'detectedAt is required'],
      default: Date.now,
    },
    diagnostics: {
      type: Map,
      of: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    collection: 'audit_migration_quarantine',
    autoIndex: true,
  },
);

/**
 * Deterministic deduplication preventing duplicate quarantine entries
 * for the same source record and reason code across retries or re-runs.
 */
auditMigrationQuarantineSchema.index(
  { sourceCollection: 1, sourceId: 1, reasonCode: 1 },
  {
    unique: true,
    name: 'uniq_quarantine_source_reason',
  },
);

export const AuditMigrationQuarantineModel: Model<IAuditMigrationQuarantineDocument> =
  mongoose.models.AuditMigrationQuarantine ||
  mongoose.model<IAuditMigrationQuarantineDocument>(
    'AuditMigrationQuarantine',
    auditMigrationQuarantineSchema,
  );
