import mongoose, { Schema, type Document, type Model } from 'mongoose';
import { type AuditProvenanceSourceCollection, type AuditScalarValue } from '@thehomez/shared-types';
import { APPROVED_PROVENANCE_COLLECTIONS } from './audit-log.model.js';
import { isSensitiveField } from '../services/audit/audit-redaction.js';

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

const SIGNED_URL_PATTERN = /(https?:\/\/[^\s]+[?&](?:token|signature|Expires|Signature|Key-Pair-Id|sig)=[^&\s]+)/i;

function validateDiagnosticsMap(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  const entries = val instanceof Map ? Array.from(val.entries()) : typeof val === 'object' && !Array.isArray(val) ? Object.entries(val) : null;
  if (!entries) return false;
  if (entries.length > 20) return false;

  const plain: Record<string, unknown> = {};
  for (const [k, v] of entries) {
    if (typeof k !== 'string' || k.length === 0 || k.length > 64 || !/^[a-zA-Z0-9_.-]+$/.test(k)) {
      return false;
    }
    if (isSensitiveField(k)) {
      return false;
    }
    if (v === null || v === undefined || typeof v === 'boolean') {
      plain[k] = v ?? null;
    } else if (typeof v === 'number') {
      if (!Number.isFinite(v)) return false;
      plain[k] = v;
    } else if (typeof v === 'string') {
      if (v.length > 500 || SIGNED_URL_PATTERN.test(v)) return false;
      plain[k] = v;
    } else {
      return false;
    }
  }

  return Buffer.byteLength(JSON.stringify(plain), 'utf8') <= 4096;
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
      validate: {
        validator: validateDiagnosticsMap,
        message: 'diagnostics must be a bounded map of non-sensitive scalar values (max 20 keys, 500 chars/value, 4096 bytes total)',
      },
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
