import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import type { AuditProvenanceSourceCollection } from '@thehomez/shared-types';
import { AuditLogModel } from '../../../models/audit-log.model.js';
import { AuditMigrationQuarantineModel } from '../../../models/audit-migration-quarantine.model.js';
import { withTransaction } from '../../../database/transaction.js';
import { parseMongoUri } from '../../../database/test-guard.js';
import { AuditLogService } from '../audit-log.service.js';
import {
  migrationCheckpointService,
  DEFAULT_LEASE_DURATION_MS,
  CheckpointError,
} from './checkpoint.service.js';
import { verifyCanonicalEquivalence } from './provenance-verifier.js';
import { partnerAuditSourceAdapter } from './adapters/partner-audit.adapter.js';
import { customerAuditSourceAdapter } from './adapters/customer-audit.adapter.js';
import { orderAuditSourceAdapter } from './adapters/order-audit.adapter.js';
import { priceHistorySourceAdapter } from './adapters/price-history.adapter.js';
import { partnerAvailabilitySourceAdapter } from './adapters/partner-availability.adapter.js';
import { partnerApplicationSourceAdapter } from './adapters/partner-application.adapter.js';
import type {
  IHistoricalAuditSourceAdapter,
  IMigrationExecutionOptions,
  IMigrationRunResult,
  SourceCursor,
} from './types.js';

const LOCAL_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '0.0.0.0']);
const REQUIRED_STAGE_B_TEST_DB = 'thehomez_test';

export class MigrationSafetyError extends Error {
  constructor(
    public readonly code:
      | 'EXECUTION_NOT_AUTHORIZED'
      | 'PRODUCTION_EXECUTION_BLOCKED'
      | 'NON_TEST_ENVIRONMENT_BLOCKED'
      | 'ISOLATED_TEST_DB_REQUIRED'
      | 'UNSUPPORTED_SOURCE',
    message: string,
  ) {
    super(message);
    this.name = 'MigrationSafetyError';
  }
}

class ProvenanceAnomalyHaltError extends Error {
  constructor(
    public readonly sourceCollection: AuditProvenanceSourceCollection,
    public readonly sourceId: string,
    public readonly diffFields: string[],
  ) {
    super(
      `Provenance integrity anomaly detected for ${sourceCollection}:${sourceId} (diffFields: ${diffFields.join(', ')})`,
    );
    this.name = 'ProvenanceAnomalyHaltError';
  }
}

export const DEFAULT_ADAPTERS: Record<
  AuditProvenanceSourceCollection,
  IHistoricalAuditSourceAdapter<any>
> = {
  partner_audit_logs: partnerAuditSourceAdapter,
  customer_audit_logs: customerAuditSourceAdapter,
  order_audit_logs: orderAuditSourceAdapter,
  price_history: priceHistorySourceAdapter,
  partner_availability_history: partnerAvailabilitySourceAdapter,
  'partner_applications.auditHistory': partnerApplicationSourceAdapter,
};

async function verifyIsolatedTestDatabase(): Promise<void> {
  const configuredUri =
    process.env.MONGODB_TEST_URI ||
    process.env.TEST_MONGODB_URI ||
    process.env.MONGODB_URI ||
    '';

  if (configuredUri.trim().length > 0) {
    let parsed;
    try {
      parsed = parseMongoUri(configuredUri);
    } catch {
      throw new MigrationSafetyError(
        'ISOLATED_TEST_DB_REQUIRED',
        'Stage B migration rejected: malformed database URI configuration',
      );
    }
    if (parsed.isRemote) {
      throw new MigrationSafetyError(
        'ISOLATED_TEST_DB_REQUIRED',
        'Stage B migration rejected: remote database connections are strictly prohibited',
      );
    }
    if (parsed.dbName && parsed.dbName !== REQUIRED_STAGE_B_TEST_DB) {
      throw new MigrationSafetyError(
        'ISOLATED_TEST_DB_REQUIRED',
        `Stage B migration rejected: configured database must be "${REQUIRED_STAGE_B_TEST_DB}"`,
      );
    }
  }

  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new MigrationSafetyError(
      'ISOLATED_TEST_DB_REQUIRED',
      'Stage B migration rejected: active connection to isolated local test replica set is required',
    );
  }

  const dbName = mongoose.connection.db.databaseName;
  if (dbName !== REQUIRED_STAGE_B_TEST_DB) {
    throw new MigrationSafetyError(
      'ISOLATED_TEST_DB_REQUIRED',
      `Stage B migration rejected: connected database "${dbName}" is not "${REQUIRED_STAGE_B_TEST_DB}"`,
    );
  }

  const host = (mongoose.connection.host || '').trim().toLowerCase();
  if (!LOCAL_LOOPBACK_HOSTS.has(host)) {
    throw new MigrationSafetyError(
      'ISOLATED_TEST_DB_REQUIRED',
      'Stage B migration rejected: database host must be local loopback',
    );
  }

  try {
    const helloRes = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!helloRes || typeof helloRes.setName !== 'string' || helloRes.setName.trim().length === 0) {
      throw new MigrationSafetyError(
        'ISOLATED_TEST_DB_REQUIRED',
        'Stage B migration rejected: connected local MongoDB instance must be a replica set',
      );
    }
  } catch (err) {
    if (err instanceof MigrationSafetyError) throw err;
    throw new MigrationSafetyError(
      'ISOLATED_TEST_DB_REQUIRED',
      'Stage B migration rejected: unable to verify local MongoDB replica-set topology',
    );
  }
}

export class HistoricalAuditMigrationEngine {
  constructor(
    private readonly adapters: Partial<
      Record<AuditProvenanceSourceCollection, IHistoricalAuditSourceAdapter<any>>
    > = DEFAULT_ADAPTERS,
  ) {}

  public async runSourceMigration(
    options: IMigrationExecutionOptions,
  ): Promise<IMigrationRunResult> {
    if (process.env.NODE_ENV === 'production') {
      throw new MigrationSafetyError(
        'PRODUCTION_EXECUTION_BLOCKED',
        'Stage B historical migration does not permit production execution; production authorization belongs to AUD-4D',
      );
    }

    if (process.env.NODE_ENV !== 'test') {
      throw new MigrationSafetyError(
        'NON_TEST_ENVIRONMENT_BLOCKED',
        `Stage B historical migration is restricted to NODE_ENV="test" (received "${process.env.NODE_ENV ?? 'unset'}")`,
      );
    }

    // Operational safety: default to non-executing unless explicitly authorized
    if (!options.execute || options.confirmExecution !== 'AUTHORIZED_HISTORICAL_MIGRATION') {
      throw new MigrationSafetyError(
        'EXECUTION_NOT_AUTHORIZED',
        'Historical migration execution requires explicit execute=true and confirmExecution="AUTHORIZED_HISTORICAL_MIGRATION"',
      );
    }

    await verifyIsolatedTestDatabase();

    const adapter = this.adapters[options.sourceCollection];
    if (!adapter) {
      throw new MigrationSafetyError(
        'UNSUPPORTED_SOURCE',
        `No adapter registered for source collection "${options.sourceCollection}"`,
      );
    }

    const batchSize = Math.min(Math.max(options.batchSize ?? 100, 1), 500);
    const leaseDurationMs = options.leaseDurationMs ?? DEFAULT_LEASE_DURATION_MS;
    const leaseOwnerId = options.leaseOwnerId || `worker-${randomUUID()}`;

    const checkpoint = await migrationCheckpointService.acquireLease({
      runId: options.runId,
      sourceCollection: options.sourceCollection,
      cutoffTimestamp: options.cutoffTimestamp,
      leaseOwnerId,
      leaseDurationMs,
    });

    const checkpointId = checkpoint._id.toString();
    let lastLeaseRenewalAt = Date.now();
    let cursor: SourceCursor = {
      timestamp: checkpoint.cursorTimestamp ?? null,
      id: checkpoint.cursorId ?? null,
    };

    let processedCount = checkpoint.processedCount || 0;
    let migratedCount = checkpoint.migratedCount || 0;
    let quarantinedCount = checkpoint.quarantinedCount || 0;
    let skippedDuplicateCount = checkpoint.skippedDuplicateCount || 0;
    let anomalyCount = checkpoint.anomalyCount || 0;

    try {
      while (true) {
        const { items, nextCursor } = await adapter.fetchBatch(
          cursor,
          batchSize,
          options.cutoffTimestamp,
        );

        // Synchronous lease renewal if fetchBatch took >= half the lease duration
        if (Date.now() - lastLeaseRenewalAt >= Math.floor(leaseDurationMs / 2)) {
          await migrationCheckpointService.renewLease(
            checkpointId,
            leaseOwnerId,
            leaseDurationMs,
          );
          lastLeaseRenewalAt = Date.now();
        }

        if (items.length === 0) {
          await migrationCheckpointService.finalizeCheckpoint(
            checkpointId,
            leaseOwnerId,
            'COMPLETED',
            null,
          );
          return {
            runId: options.runId,
            sourceCollection: options.sourceCollection,
            status: 'COMPLETED',
            processedCount,
            migratedCount,
            quarantinedCount,
            skippedDuplicateCount,
            anomalyCount,
            finalCursor: cursor,
          };
        }

        let batchProcessed = 0;
        let batchMigrated = 0;
        let batchQuarantined = 0;
        let batchSkippedDuplicate = 0;

        await withTransaction(async (session) => {
          batchProcessed = 0;
          batchMigrated = 0;
          batchQuarantined = 0;
          batchSkippedDuplicate = 0;

          for (const item of items) {
            const outcomes = adapter.mapItem(item);
            for (const outcome of outcomes) {
              batchProcessed++;

              if (outcome.status === 'QUARANTINE') {
                await AuditMigrationQuarantineModel.updateOne(
                  {
                    sourceCollection: outcome.sourceCollection,
                    sourceId: outcome.sourceId,
                    reasonCode: outcome.reasonCode,
                  },
                  {
                    $setOnInsert: {
                      sourceCollection: outcome.sourceCollection,
                      sourceId: outcome.sourceId,
                      reasonCode: outcome.reasonCode,
                      failureCategory: outcome.failureCategory,
                      runId: options.runId,
                      detectedAt: new Date(),
                      diagnostics: outcome.diagnostics,
                    },
                  },
                  { upsert: true, session },
                );
                batchQuarantined++;
                continue;
              }

              // MAPPED outcome: check provenance uniqueness & equivalence
              const existingCanonical = await AuditLogModel.findOne({
                'source.collection': outcome.sourceCollection,
                'source.id': outcome.sourceId,
              })
                .session(session)
                .lean();

              if (existingCanonical) {
                const comparison = verifyCanonicalEquivalence(existingCanonical, outcome.event);
                if (comparison.match) {
                  batchSkippedDuplicate++;
                  continue;
                }
                throw new ProvenanceAnomalyHaltError(
                  outcome.sourceCollection,
                  outcome.sourceId,
                  comparison.diffFields,
                );
              }

              await AuditLogService.recordEvent(outcome.event, { session });
              batchMigrated++;
            }
          }

          await migrationCheckpointService.advanceCheckpointInSession(
            {
              checkpointId,
              leaseOwnerId,
              leaseDurationMs,
              cursor: nextCursor,
              deltas: {
                processed: batchProcessed,
                migrated: batchMigrated,
                quarantined: batchQuarantined,
                skippedDuplicate: batchSkippedDuplicate,
                anomaly: 0,
              },
            },
            session,
          );
        });

        cursor = nextCursor;
        lastLeaseRenewalAt = Date.now();
        processedCount += batchProcessed;
        migratedCount += batchMigrated;
        quarantinedCount += batchQuarantined;
        skippedDuplicateCount += batchSkippedDuplicate;
      }
    } catch (err: unknown) {
      if (err instanceof ProvenanceAnomalyHaltError) {
        try {
          await withTransaction(async (session) => {
            await AuditMigrationQuarantineModel.updateOne(
              {
                sourceCollection: err.sourceCollection,
                sourceId: err.sourceId,
                reasonCode: 'PROVENANCE_INTEGRITY_ANOMALY',
              },
              {
                $setOnInsert: {
                  sourceCollection: err.sourceCollection,
                  sourceId: err.sourceId,
                  reasonCode: 'PROVENANCE_INTEGRITY_ANOMALY',
                  failureCategory: 'PROVENANCE_MISMATCH',
                  runId: options.runId,
                  detectedAt: new Date(),
                  diagnostics: {
                    diffFields: err.diffFields.join(',').slice(0, 200),
                  },
                },
              },
              { upsert: true, session },
            );
            await migrationCheckpointService.finalizeCheckpoint(
              checkpointId,
              leaseOwnerId,
              'HALTED_ANOMALY',
              err.message,
              session,
              { quarantined: 1, anomaly: 1 },
            );
          });
        } catch (recoveryErr: unknown) {
          const recoveryMessage =
            recoveryErr instanceof Error ? recoveryErr.message : String(recoveryErr);
          return {
            runId: options.runId,
            sourceCollection: options.sourceCollection,
            status: 'ANOMALY_RECOVERY_FAILED',
            processedCount,
            migratedCount,
            quarantinedCount,
            skippedDuplicateCount,
            anomalyCount,
            finalCursor: cursor,
            haltedReason: err.message,
            recoveryError: recoveryMessage,
          };
        }

        anomalyCount += 1;
        quarantinedCount += 1;
        return {
          runId: options.runId,
          sourceCollection: options.sourceCollection,
          status: 'HALTED_ANOMALY',
          processedCount,
          migratedCount,
          quarantinedCount,
          skippedDuplicateCount,
          anomalyCount,
          finalCursor: cursor,
          haltedReason: err.message,
        };
      }

      // On non-fencing errors, mark checkpoint FAILED (best-effort fenced)
      if (!(err instanceof CheckpointError && err.code === 'LEASE_FENCING_LOST')) {
        try {
          await migrationCheckpointService.finalizeCheckpoint(
            checkpointId,
            leaseOwnerId,
            'FAILED',
            err instanceof Error ? err.message : String(err),
          );
        } catch {
          // Ignore if lease was already lost
        }
      }
      throw err;
    }
  }
}

export const historicalAuditMigrationEngine = new HistoricalAuditMigrationEngine();
