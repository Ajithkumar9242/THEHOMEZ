import { randomUUID } from 'node:crypto';
import type { AuditProvenanceSourceCollection } from '@thehomez/shared-types';
import { AuditLogModel } from '../../../models/audit-log.model.js';
import { AuditMigrationQuarantineModel } from '../../../models/audit-migration-quarantine.model.js';
import { withTransaction } from '../../../database/transaction.js';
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

export class MigrationSafetyError extends Error {
  constructor(
    public readonly code: 'EXECUTION_NOT_AUTHORIZED' | 'PRODUCTION_EXECUTION_BLOCKED' | 'UNSUPPORTED_SOURCE',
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

export class HistoricalAuditMigrationEngine {
  constructor(
    private readonly adapters: Partial<
      Record<AuditProvenanceSourceCollection, IHistoricalAuditSourceAdapter<any>>
    > = DEFAULT_ADAPTERS,
  ) {}

  public async runSourceMigration(
    options: IMigrationExecutionOptions,
  ): Promise<IMigrationRunResult> {
    // Operational safety: default to non-executing unless explicitly authorized
    if (!options.execute || options.confirmExecution !== 'AUTHORIZED_HISTORICAL_MIGRATION') {
      throw new MigrationSafetyError(
        'EXECUTION_NOT_AUTHORIZED',
        'Historical migration execution requires explicit execute=true and confirmExecution="AUTHORIZED_HISTORICAL_MIGRATION"',
      );
    }

    if (process.env.NODE_ENV === 'production' && !options.allowProduction) {
      throw new MigrationSafetyError(
        'PRODUCTION_EXECUTION_BLOCKED',
        'Historical migration is blocked in production environments without explicit allowProduction=true',
      );
    }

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
        processedCount += batchProcessed;
        migratedCount += batchMigrated;
        quarantinedCount += batchQuarantined;
        skippedDuplicateCount += batchSkippedDuplicate;
      }
    } catch (err: unknown) {
      if (err instanceof ProvenanceAnomalyHaltError) {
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
          );
        });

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
