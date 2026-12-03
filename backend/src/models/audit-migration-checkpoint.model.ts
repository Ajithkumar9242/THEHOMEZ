import mongoose, { Schema, type Document, type Model } from 'mongoose';
import { type AuditProvenanceSourceCollection } from '@thehomez/shared-types';
import { APPROVED_PROVENANCE_COLLECTIONS } from './audit-log.model.js';

export type MigrationRunStatus =
  | 'RUNNING'
  | 'COMPLETED'
  | 'FAILED'
  | 'HALTED_ANOMALY';

export interface IAuditMigrationCheckpointDocument extends Document {
  runId: string;
  sourceCollection: AuditProvenanceSourceCollection;
  status: MigrationRunStatus;
  leaseOwnerId?: string | null;
  leaseAcquiredAt?: Date | null;
  leaseExpiresAt?: Date | null;
  heartbeatAt?: Date | null;
  cursorTimestamp: Date | null;
  cursorId: string | null;
  cutoffTimestamp: Date;
  processedCount: number;
  migratedCount: number;
  quarantinedCount: number;
  skippedDuplicateCount: number;
  anomalyCount: number;
  lastError?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const auditMigrationCheckpointSchema = new Schema<IAuditMigrationCheckpointDocument>(
  {
    runId: {
      type: String,
      required: [true, 'runId is required'],
      trim: true,
      maxlength: [128, 'runId cannot exceed 128 characters'],
    },
    sourceCollection: {
      type: String,
      required: [true, 'sourceCollection is required'],
      enum: [...APPROVED_PROVENANCE_COLLECTIONS],
    },
    status: {
      type: String,
      required: [true, 'status is required'],
      enum: ['RUNNING', 'COMPLETED', 'FAILED', 'HALTED_ANOMALY'],
      default: 'RUNNING',
    },
    leaseOwnerId: {
      type: String,
      default: null,
      trim: true,
      maxlength: [128, 'leaseOwnerId cannot exceed 128 characters'],
    },
    leaseAcquiredAt: {
      type: Date,
      default: null,
    },
    leaseExpiresAt: {
      type: Date,
      default: null,
    },
    heartbeatAt: {
      type: Date,
      default: null,
    },
    cursorTimestamp: {
      type: Date,
      default: null,
    },
    cursorId: {
      type: String,
      default: null,
      trim: true,
      validate: {
        validator: (v: string | null) => v === null || /^[0-9a-fA-F]{24}$/.test(v),
        message: 'cursorId must be null or a 24-character hex ObjectId string',
      },
    },
    cutoffTimestamp: {
      type: Date,
      required: [true, 'cutoffTimestamp is required'],
    },
    processedCount: { type: Number, required: true, default: 0, min: 0 },
    migratedCount: { type: Number, required: true, default: 0, min: 0 },
    quarantinedCount: { type: Number, required: true, default: 0, min: 0 },
    skippedDuplicateCount: { type: Number, required: true, default: 0, min: 0 },
    anomalyCount: { type: Number, required: true, default: 0, min: 0 },
    lastError: {
      type: String,
      default: null,
      trim: true,
      maxlength: [500, 'lastError cannot exceed 500 characters'],
    },
  },
  {
    timestamps: true,
    collection: 'audit_migration_checkpoints',
    autoIndex: true,
  },
);

/**
 * Guarantees at most ONE active RUNNING migration lease per source collection.
 */
auditMigrationCheckpointSchema.index(
  { sourceCollection: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'RUNNING' },
    name: 'uniq_active_migration_lease_per_source',
  },
);

/**
 * Unique identity per (runId, sourceCollection) for historical run tracking.
 */
auditMigrationCheckpointSchema.index(
  { runId: 1, sourceCollection: 1 },
  {
    unique: true,
    name: 'uniq_migration_run_source',
  },
);

export const AuditMigrationCheckpointModel: Model<IAuditMigrationCheckpointDocument> =
  mongoose.models.AuditMigrationCheckpoint ||
  mongoose.model<IAuditMigrationCheckpointDocument>(
    'AuditMigrationCheckpoint',
    auditMigrationCheckpointSchema,
  );
