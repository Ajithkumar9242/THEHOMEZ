import type { AuditProvenanceSourceCollection, AuditScalarValue } from '@thehomez/shared-types';
import type { RecordAuditEventInput } from '../audit-log.service.js';
import type { QuarantineReasonCode } from '../../../models/audit-migration-quarantine.model.js';

export interface SourceCursor {
  timestamp: Date | null;
  id: string | null;
}

export interface QuarantineDirective {
  status: 'QUARANTINE';
  sourceCollection: AuditProvenanceSourceCollection;
  sourceId: string;
  reasonCode: QuarantineReasonCode;
  failureCategory: string;
  diagnostics: Record<string, AuditScalarValue>;
  /** Optional safe partial event used only for read-only canonical comparison diagnostics. */
  comparisonEvent?: RecordAuditEventInput;
}

export interface MappedEventDirective {
  status: 'MAPPED';
  sourceCollection: AuditProvenanceSourceCollection;
  sourceId: string;
  event: RecordAuditEventInput;
}

export type AdapterItemOutcome = MappedEventDirective | QuarantineDirective;

export interface AdapterBatchFetchResult<TSource> {
  items: TSource[];
  nextCursor: SourceCursor;
}

/**
 * Contract for every historical audit source adapter.
 * Each adapter is responsible for deterministic batch fetching and pure mapping/validation.
 * `cutoffTimestamp` is supplied again at mapping time so embedded sources do not rely on
 * mutable per-fetch adapter state when multiple dry-runs overlap.
 */
export interface IHistoricalAuditSourceAdapter<TSource = unknown> {
  readonly sourceCollection: AuditProvenanceSourceCollection;
  fetchBatch(
    cursor: SourceCursor,
    batchSize: number,
    cutoffTimestamp: Date,
  ): Promise<AdapterBatchFetchResult<TSource>>;
  mapItem(item: TSource, cutoffTimestamp?: Date): AdapterItemOutcome[];
}

export interface IMigrationExecutionOptions {
  runId: string;
  sourceCollection: AuditProvenanceSourceCollection;
  cutoffTimestamp: Date;
  batchSize?: number;
  leaseDurationMs?: number;
  leaseOwnerId?: string;
  execute: boolean;
  confirmExecution?: 'AUTHORIZED_HISTORICAL_MIGRATION';
}

export interface IMigrationRunResult {
  runId: string;
  sourceCollection: AuditProvenanceSourceCollection;
  status: 'COMPLETED' | 'HALTED_ANOMALY' | 'FAILED' | 'ANOMALY_RECOVERY_FAILED';
  processedCount: number;
  migratedCount: number;
  quarantinedCount: number;
  skippedDuplicateCount: number;
  anomalyCount: number;
  finalCursor: SourceCursor;
  haltedReason?: string;
  recoveryError?: string;
}
