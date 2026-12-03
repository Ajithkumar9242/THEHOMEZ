import { randomUUID } from 'node:crypto';
import type { ClientSession } from 'mongoose';
import type { AuditProvenanceSourceCollection } from '@thehomez/shared-types';
import {
  AuditMigrationCheckpointModel,
  type IAuditMigrationCheckpointDocument,
  type MigrationRunStatus,
} from '../../../models/audit-migration-checkpoint.model.js';
import type { SourceCursor } from './types.js';

export type CheckpointErrorCode =
  | 'COMPETING_LEASE_ACTIVE'
  | 'MALFORMED_CHECKPOINT_LEASE'
  | 'LEASE_FENCING_LOST'
  | 'DUPLICATE_RUN_ID';

export class CheckpointError extends Error {
  constructor(
    public readonly code: CheckpointErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'CheckpointError';
  }
}

export interface AcquireLeaseParams {
  runId: string;
  sourceCollection: AuditProvenanceSourceCollection;
  cutoffTimestamp: Date;
  leaseOwnerId?: string;
  leaseDurationMs?: number;
}

export interface AdvanceCheckpointParams {
  checkpointId: string;
  leaseOwnerId: string;
  leaseDurationMs: number;
  cursor: SourceCursor;
  deltas: {
    processed: number;
    migrated: number;
    quarantined: number;
    skippedDuplicate: number;
    anomaly: number;
  };
}

export const DEFAULT_LEASE_DURATION_MS = 60_000;

export class MigrationCheckpointService {
  /**
   * Atomically acquires an exclusive RUNNING lease for a source collection.
   * - Rejects competing active leases (`COMPETING_LEASE_ACTIVE`).
   * - Refuses silent takeover if an existing RUNNING checkpoint has missing/malformed `leaseExpiresAt` (`MALFORMED_CHECKPOINT_LEASE`).
   * - Takes over expired RUNNING leases atomically.
   */
  public async acquireLease(params: AcquireLeaseParams): Promise<IAuditMigrationCheckpointDocument> {
    const now = new Date();
    const leaseDurationMs = params.leaseDurationMs ?? DEFAULT_LEASE_DURATION_MS;
    const leaseOwnerId = params.leaseOwnerId || `worker-${randomUUID()}`;
    const leaseExpiresAt = new Date(now.getTime() + leaseDurationMs);

    // 1. Inspect any existing RUNNING checkpoint for malformed/missing lease expiry
    const existingRunning = await AuditMigrationCheckpointModel.findOne({
      sourceCollection: params.sourceCollection,
      status: 'RUNNING',
    }).lean();

    if (existingRunning) {
      const exp = existingRunning.leaseExpiresAt;
      const isValidExpiry = exp instanceof Date && !isNaN(exp.getTime());
      if (!isValidExpiry || !existingRunning.leaseOwnerId) {
        throw new CheckpointError(
          'MALFORMED_CHECKPOINT_LEASE',
          `Existing RUNNING checkpoint for ${params.sourceCollection} has missing or malformed lease fields; explicit recovery required`,
        );
      }

      if (exp.getTime() > now.getTime()) {
        throw new CheckpointError(
          'COMPETING_LEASE_ACTIVE',
          `Active migration lease already held by ${existingRunning.leaseOwnerId} until ${exp.toISOString()}`,
        );
      }

      // Expired lease: atomic takeover fenced on valid expired Date
      let takenOver: IAuditMigrationCheckpointDocument | null;
      try {
        takenOver = await AuditMigrationCheckpointModel.findOneAndUpdate(
          {
            _id: existingRunning._id,
            status: 'RUNNING',
            leaseExpiresAt: { $type: 'date', $lte: now },
          },
          {
            $set: {
              runId: params.runId,
              leaseOwnerId,
              leaseAcquiredAt: now,
              leaseExpiresAt,
              heartbeatAt: now,
              cutoffTimestamp: params.cutoffTimestamp,
              lastError: null,
            },
          },
          { new: true },
        );
      } catch (err: unknown) {
        const mongoErr = err as { code?: number };
        if (mongoErr?.code === 11000) {
          throw new CheckpointError(
            'DUPLICATE_RUN_ID',
            `Cannot take over expired lease for ${params.sourceCollection}: runId "${params.runId}" already exists`,
          );
        }
        throw err;
      }

      if (!takenOver) {
        throw new CheckpointError(
          'COMPETING_LEASE_ACTIVE',
          `Expired lease for ${params.sourceCollection} was concurrently acquired by another worker`,
        );
      }
      return takenOver;
    }

    // 2. No RUNNING checkpoint observed: create new RUNNING checkpoint (unique partial index enforces exclusivity)
    try {
      const created = await AuditMigrationCheckpointModel.create({
        runId: params.runId,
        sourceCollection: params.sourceCollection,
        status: 'RUNNING',
        leaseOwnerId,
        leaseAcquiredAt: now,
        leaseExpiresAt,
        heartbeatAt: now,
        cursorTimestamp: null,
        cursorId: null,
        cutoffTimestamp: params.cutoffTimestamp,
      });
      return created;
    } catch (err: unknown) {
      const mongoErr = err as { code?: number; message?: string };
      if (mongoErr?.code === 11000) {
        throw new CheckpointError(
          'COMPETING_LEASE_ACTIVE',
          `Competing active migration lease detected for ${params.sourceCollection}`,
        );
      }
      throw err;
    }
  }

  /**
   * Explicit administrative recovery for a RUNNING checkpoint with missing/malformed lease expiry.
   * Marks it FAILED so a new run can cleanly acquire a fresh lease.
   */
  public async recoverMalformedCheckpoint(
    sourceCollection: AuditProvenanceSourceCollection,
    reason = 'Recovered malformed RUNNING checkpoint lease',
  ): Promise<IAuditMigrationCheckpointDocument | null> {
    const existing = await AuditMigrationCheckpointModel.findOne({
      sourceCollection,
      status: 'RUNNING',
    });
    if (!existing) return null;

    const exp = existing.leaseExpiresAt;
    const isValidExpiry = exp instanceof Date && !isNaN(exp.getTime());
    if (isValidExpiry && existing.leaseOwnerId) {
      throw new CheckpointError(
        'COMPETING_LEASE_ACTIVE',
        `Checkpoint for ${sourceCollection} has a valid lease structure and is not malformed`,
      );
    }

    return AuditMigrationCheckpointModel.findOneAndUpdate(
      { _id: existing._id, status: 'RUNNING' },
      {
        $set: {
          status: 'FAILED',
          leaseOwnerId: null,
          leaseExpiresAt: null,
          lastError: reason.slice(0, 500),
        },
      },
      { new: true },
    );
  }

  /**
   * Renews an active lease held by `leaseOwnerId`.
   * Throws `LEASE_FENCING_LOST` if ownership or unexpired lease condition is no longer met.
   */
  public async renewLease(
    checkpointId: string,
    leaseOwnerId: string,
    leaseDurationMs = DEFAULT_LEASE_DURATION_MS,
  ): Promise<IAuditMigrationCheckpointDocument> {
    const now = new Date();
    const nextExpiry = new Date(now.getTime() + leaseDurationMs);

    const renewed = await AuditMigrationCheckpointModel.findOneAndUpdate(
      {
        _id: checkpointId,
        status: 'RUNNING',
        leaseOwnerId,
        leaseExpiresAt: { $type: 'date', $gt: now },
      },
      {
        $set: {
          heartbeatAt: now,
          leaseExpiresAt: nextExpiry,
        },
      },
      { new: true },
    );

    if (!renewed) {
      throw new CheckpointError(
        'LEASE_FENCING_LOST',
        `Lease renewal failed: worker ${leaseOwnerId} no longer holds an unexpired RUNNING lease`,
      );
    }
    return renewed;
  }

  /**
   * Advances cursor and counters atomically inside the batch MongoDB transaction session,
   * fenced on checkpoint identity, RUNNING status, leaseOwnerId, and unexpired lease.
   */
  public async advanceCheckpointInSession(
    params: AdvanceCheckpointParams,
    session: ClientSession,
  ): Promise<void> {
    const now = new Date();
    const nextExpiry = new Date(now.getTime() + params.leaseDurationMs);

    const updateRes = await AuditMigrationCheckpointModel.updateOne(
      {
        _id: params.checkpointId,
        status: 'RUNNING',
        leaseOwnerId: params.leaseOwnerId,
        leaseExpiresAt: { $type: 'date', $gt: now },
      },
      {
        $set: {
          cursorTimestamp: params.cursor.timestamp,
          cursorId: params.cursor.id,
          heartbeatAt: now,
          leaseExpiresAt: nextExpiry,
        },
        $inc: {
          processedCount: params.deltas.processed,
          migratedCount: params.deltas.migrated,
          quarantinedCount: params.deltas.quarantined,
          skippedDuplicateCount: params.deltas.skippedDuplicate,
          anomalyCount: params.deltas.anomaly,
        },
      },
      { session },
    );

    if (updateRes.matchedCount === 0) {
      throw new CheckpointError(
        'LEASE_FENCING_LOST',
        `Checkpoint advancement fenced out: worker ${params.leaseOwnerId} lost lease ownership or lease expired`,
      );
    }
  }

  /**
   * Finalizes a checkpoint run (COMPLETED, HALTED_ANOMALY, or FAILED),
   * fenced on RUNNING status, leaseOwnerId, and unexpired leaseExpiresAt.
   */
  public async finalizeCheckpoint(
    checkpointId: string,
    leaseOwnerId: string,
    status: Exclude<MigrationRunStatus, 'RUNNING'>,
    lastError?: string | null,
    session?: ClientSession,
    deltas?: Partial<AdvanceCheckpointParams['deltas']>,
  ): Promise<void> {
    const now = new Date();
    const incFields: Record<string, number> = {};
    if (deltas?.processed) incFields.processedCount = deltas.processed;
    if (deltas?.migrated) incFields.migratedCount = deltas.migrated;
    if (deltas?.quarantined) incFields.quarantinedCount = deltas.quarantined;
    if (deltas?.skippedDuplicate) incFields.skippedDuplicateCount = deltas.skippedDuplicate;
    if (deltas?.anomaly) incFields.anomalyCount = deltas.anomaly;

    const updateDoc: Record<string, unknown> = {
      $set: {
        status,
        leaseOwnerId: null,
        leaseExpiresAt: null,
        heartbeatAt: now,
        ...(lastError !== undefined ? { lastError: lastError ? lastError.slice(0, 500) : null } : {}),
      },
    };
    if (Object.keys(incFields).length > 0) {
      updateDoc.$inc = incFields;
    }

    const updateRes = await AuditMigrationCheckpointModel.updateOne(
      {
        _id: checkpointId,
        status: 'RUNNING',
        leaseOwnerId,
        leaseExpiresAt: { $type: 'date', $gt: now },
      },
      updateDoc,
      session ? { session } : undefined,
    );

    if (updateRes.matchedCount === 0) {
      throw new CheckpointError(
        'LEASE_FENCING_LOST',
        `Checkpoint finalization fenced out for worker ${leaseOwnerId}`,
      );
    }
  }
}

export const migrationCheckpointService = new MigrationCheckpointService();
