import mongoose from 'mongoose';
import type { AuditProvenanceSourceCollection } from '@thehomez/shared-types';
import { AuditLogModel } from '../../../models/audit-log.model.js';
import { verifyCanonicalEquivalence, type ProvenanceComparisonDiagnostic } from './provenance-verifier.js';
import { DEFAULT_ADAPTERS } from './adapter-registry.js';
import type { AdapterItemOutcome, IHistoricalAuditSourceAdapter, SourceCursor } from './types.js';

export const DRY_RUN_CLASSIFICATIONS = [
  'ELIGIBLE',
  'ALREADY_CANONICAL_MATCH',
  'PROVENANCE_INTEGRITY_ANOMALY',
  'QUARANTINE_REQUIRED',
  'DUPLICATE_SOURCE_IDENTITY',
] as const;
export type DryRunClassification = (typeof DRY_RUN_CLASSIFICATIONS)[number];
export const COMPARISON_DIAGNOSTICS: readonly ProvenanceComparisonDiagnostic[] = [
  'COMPLETE_EQUIVALENCE', 'PARTIAL_EQUIVALENCE', 'COMPARABLE_FIELD_MISMATCH', 'UNCOMPARABLE_EVENT',
];

export interface DryRunSourceReport {
  sourceCollection: AuditProvenanceSourceCollection;
  cutoffTimestamp: Date;
  discoveredEventCount: number;
  classifications: Record<DryRunClassification, number>;
  earliestValidEventTimestamp: Date | null;
  latestValidEventTimestamp: Date | null;
  missingNullInvalidTimestampCount: number;
  unsupportedActionCount: number;
  unresolvedActorCount: number;
  canonicalProvenanceMatchCount: number;
  canonicalProvenanceMismatchCount: number;
  canonicalEquivalenceDiagnostics: Record<ProvenanceComparisonDiagnostic, number>;
  /** Number of quarantined events whose canonical counterpart has a comparable mismatch. */
  canonicalProvenanceMismatchAlsoPresent: number;
  /** Quarantined counterparts found but lacking enough safe data to compare. */
  canonicalProvenanceNotComparableAlsoPresent: number;
  configuredBatchSize: number;
  batchesProcessed: number;
  maxBatchItemCount: number;
  paginationComplete: boolean;
}

export interface AuditMigrationDryRunReport {
  mode: 'READ_ONLY_DRY_RUN';
  cutoffTimestamp: Date;
  sources: DryRunSourceReport[];
  aggregate: Omit<DryRunSourceReport, 'sourceCollection' | 'cutoffTimestamp' | 'paginationComplete' | 'configuredBatchSize' | 'maxBatchItemCount'> & {
    sourceCount: number;
    maxBatchItemCount: number;
    paginationComplete: boolean;
  };
}

export interface DryRunOptions {
  cutoffTimestamp: Date;
  batchSize?: number;
}

const SOURCE_COLLECTIONS: AuditProvenanceSourceCollection[] = [
  'partner_audit_logs',
  'customer_audit_logs',
  'order_audit_logs',
  'price_history',
  'partner_availability_history',
  'partner_applications.auditHistory',
];
const EMPTY_CLASSIFICATIONS = (): Record<DryRunClassification, number> => ({
  ELIGIBLE: 0,
  ALREADY_CANONICAL_MATCH: 0,
  PROVENANCE_INTEGRITY_ANOMALY: 0,
  QUARANTINE_REQUIRED: 0,
  DUPLICATE_SOURCE_IDENTITY: 0,
});
const EMPTY_COMPARISON_DIAGNOSTICS = (): Record<ProvenanceComparisonDiagnostic, number> => ({
  COMPLETE_EQUIVALENCE: 0, PARTIAL_EQUIVALENCE: 0,
  COMPARABLE_FIELD_MISMATCH: 0, UNCOMPARABLE_EVENT: 0,
});

function eventTimestamps(item: unknown, source: AuditProvenanceSourceCollection): Array<Date | null> {
  const doc = item as Record<string, unknown>;
  const asDate = (value: unknown): Date | null => {
    const date = value instanceof Date ? value : typeof value === 'string' || typeof value === 'number' ? new Date(value) : null;
    return date && Number.isFinite(date.getTime()) ? date : null;
  };
  if (source === 'partner_applications.auditHistory') {
    return (Array.isArray(doc.auditHistory) ? doc.auditHistory : []).map((entry) =>
      asDate((entry as Record<string, unknown> | null)?.timestamp),
    );
  }
  return [asDate(doc.createdAt)];
}

function makeSourceReport(sourceCollection: AuditProvenanceSourceCollection, cutoffTimestamp: Date, batchSize: number): DryRunSourceReport {
  return {
    sourceCollection, cutoffTimestamp: new Date(cutoffTimestamp), discoveredEventCount: 0,
    classifications: EMPTY_CLASSIFICATIONS(), earliestValidEventTimestamp: null,
    latestValidEventTimestamp: null, missingNullInvalidTimestampCount: 0,
    unsupportedActionCount: 0, unresolvedActorCount: 0,
    canonicalProvenanceMatchCount: 0, canonicalProvenanceMismatchCount: 0,
    canonicalEquivalenceDiagnostics: EMPTY_COMPARISON_DIAGNOSTICS(),
    canonicalProvenanceMismatchAlsoPresent: 0, canonicalProvenanceNotComparableAlsoPresent: 0,
    configuredBatchSize: batchSize, batchesProcessed: 0, maxBatchItemCount: 0,
    paginationComplete: false,
  };
}

/**
 * Dedicated read-only historical audit inspection. Classification precedence is:
 * repeated source identity, adapter quarantine, provenance mismatch, provenance match,
 * then eligible. Every adapter outcome occurrence contributes exactly one category.
 *
 * Run against a stable database snapshot or during a controlled read-only window: without
 * transactions, concurrent source or canonical writes can make one report internally
 * inconsistent. Batch documents are bounded, while exact duplicate detection retains the
 * discovered source identity set in memory (O(number of discovered events)).
 */
export class HistoricalAuditDryRunService {
  constructor(private readonly adapters: Partial<Record<AuditProvenanceSourceCollection, IHistoricalAuditSourceAdapter<any>>> = DEFAULT_ADAPTERS) {}

  public async run(options: DryRunOptions): Promise<AuditMigrationDryRunReport> {
    if (!(options.cutoffTimestamp instanceof Date) || !Number.isFinite(options.cutoffTimestamp.getTime())) {
      throw new Error('A valid fixed cutoffTimestamp is required');
    }
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db || mongoose.connection.db.databaseName !== 'thehomez_test' || !['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes((mongoose.connection.host || '').toLowerCase())) {
      throw new Error('Read-only dry-run requires the isolated local thehomez_test database');
    }
    const topology = await mongoose.connection.db.admin().command({ hello: 1 });
    if (typeof topology?.setName !== 'string' || !topology.setName.trim()) {
      throw new Error('Read-only dry-run requires a local MongoDB replica set');
    }
    const cutoff = new Date(options.cutoffTimestamp);
    const batchSize = Math.min(Math.max(Math.trunc(options.batchSize ?? 100), 1), 500);
    const sources: DryRunSourceReport[] = [];
    for (const sourceCollection of SOURCE_COLLECTIONS) {
      const adapter = this.adapters[sourceCollection];
      if (!adapter) throw new Error(`No adapter registered for ${sourceCollection}`);
      sources.push(await this.runSource(adapter, cutoff, batchSize));
    }
    const aggregate = {
      sourceCount: sources.length,
      discoveredEventCount: sources.reduce((n, s) => n + s.discoveredEventCount, 0),
      classifications: EMPTY_CLASSIFICATIONS(),
      earliestValidEventTimestamp: null as Date | null,
      latestValidEventTimestamp: null as Date | null,
      missingNullInvalidTimestampCount: sources.reduce((n, s) => n + s.missingNullInvalidTimestampCount, 0),
      unsupportedActionCount: sources.reduce((n, s) => n + s.unsupportedActionCount, 0),
      unresolvedActorCount: sources.reduce((n, s) => n + s.unresolvedActorCount, 0),
      canonicalProvenanceMatchCount: sources.reduce((n, s) => n + s.canonicalProvenanceMatchCount, 0),
      canonicalProvenanceMismatchCount: sources.reduce((n, s) => n + s.canonicalProvenanceMismatchCount, 0),
      canonicalEquivalenceDiagnostics: EMPTY_COMPARISON_DIAGNOSTICS(),
      canonicalProvenanceMismatchAlsoPresent: sources.reduce((n, s) => n + s.canonicalProvenanceMismatchAlsoPresent, 0),
      canonicalProvenanceNotComparableAlsoPresent: sources.reduce((n, s) => n + s.canonicalProvenanceNotComparableAlsoPresent, 0),
      batchesProcessed: sources.reduce((n, s) => n + s.batchesProcessed, 0),
      maxBatchItemCount: Math.max(0, ...sources.map((s) => s.maxBatchItemCount)),
      paginationComplete: sources.every((s) => s.paginationComplete),
    };
    for (const source of sources) {
      for (const classification of DRY_RUN_CLASSIFICATIONS) aggregate.classifications[classification] += source.classifications[classification];
      for (const diagnostic of COMPARISON_DIAGNOSTICS) aggregate.canonicalEquivalenceDiagnostics[diagnostic] += source.canonicalEquivalenceDiagnostics[diagnostic];
      if (source.earliestValidEventTimestamp && (!aggregate.earliestValidEventTimestamp || source.earliestValidEventTimestamp < aggregate.earliestValidEventTimestamp)) aggregate.earliestValidEventTimestamp = source.earliestValidEventTimestamp;
      if (source.latestValidEventTimestamp && (!aggregate.latestValidEventTimestamp || source.latestValidEventTimestamp > aggregate.latestValidEventTimestamp)) aggregate.latestValidEventTimestamp = source.latestValidEventTimestamp;
    }
    return { mode: 'READ_ONLY_DRY_RUN', cutoffTimestamp: cutoff, sources, aggregate };
  }

  private async runSource(adapter: IHistoricalAuditSourceAdapter<any>, cutoff: Date, batchSize: number): Promise<DryRunSourceReport> {
    const report = makeSourceReport(adapter.sourceCollection, cutoff, batchSize);
    const seen = new Set<string>();
    let cursor: SourceCursor = { timestamp: null, id: null };
    while (true) {
      const { items, nextCursor } = await adapter.fetchBatch(cursor, batchSize, cutoff);
      if (!items.length) { report.paginationComplete = true; break; }
      report.batchesProcessed++;
      report.maxBatchItemCount = Math.max(report.maxBatchItemCount, items.length);
      for (const item of items) {
        const timestamps = eventTimestamps(item, adapter.sourceCollection);
        if (adapter.sourceCollection !== 'partner_applications.auditHistory' && timestamps[0] && timestamps[0]! > cutoff) {
          continue;
        }
        for (const timestamp of timestamps) {
          if (!timestamp) report.missingNullInvalidTimestampCount++;
        }
        const outcomes: AdapterItemOutcome[] = adapter.mapItem(item, cutoff);
        for (const outcome of outcomes) {
          const mappedTimestamp = outcome.status === 'MAPPED' ? outcome.event.timestamp : undefined;
          if (mappedTimestamp instanceof Date && mappedTimestamp > cutoff) continue;
          report.discoveredEventCount++;
          const identity = `${outcome.sourceCollection}:${outcome.sourceId}`;
          const repeated = seen.has(identity);
          seen.add(identity);
          let classification: DryRunClassification;
          if (repeated) classification = 'DUPLICATE_SOURCE_IDENTITY';
          else if (outcome.status === 'QUARANTINE') {
            classification = 'QUARANTINE_REQUIRED';
            const canonical = await AuditLogModel.findOne({ 'source.collection': outcome.sourceCollection, 'source.id': outcome.sourceId })
              .select({ action: 1, timestamp: 1, actor: 1, target: 1, changes: 1, metadata: 1, reason: 1, source: 1 }).lean();
            if (canonical) {
              if (!outcome.comparisonEvent) {
                report.canonicalProvenanceNotComparableAlsoPresent++;
                report.canonicalEquivalenceDiagnostics.UNCOMPARABLE_EVENT++;
              } else {
                const comparison = verifyCanonicalEquivalence(canonical as any, outcome.comparisonEvent);
                report.canonicalEquivalenceDiagnostics[comparison.diagnostic]++;
                if (comparison.outcome === 'DIFFERENT') report.canonicalProvenanceMismatchAlsoPresent++;
                else if (comparison.outcome === 'UNKNOWN') report.canonicalProvenanceNotComparableAlsoPresent++;
              }
            }
          } else {
            const canonical = await AuditLogModel.findOne({ 'source.collection': outcome.sourceCollection, 'source.id': outcome.sourceId })
              .select({ action: 1, timestamp: 1, actor: 1, target: 1, changes: 1, metadata: 1, reason: 1, source: 1 }).lean();
            if (canonical) {
              const comparison = verifyCanonicalEquivalence(canonical as any, outcome.event);
              report.canonicalEquivalenceDiagnostics[comparison.diagnostic]++;
              classification = comparison.outcome === 'EQUAL' ? 'ALREADY_CANONICAL_MATCH' : 'PROVENANCE_INTEGRITY_ANOMALY';
              if (comparison.outcome === 'EQUAL') report.canonicalProvenanceMatchCount++;
              else if (comparison.outcome === 'DIFFERENT') report.canonicalProvenanceMismatchCount++;
            } else classification = 'ELIGIBLE';
          }
          report.classifications[classification]++;
          if (outcome.status === 'QUARANTINE') {
            if (outcome.reasonCode === 'UNSUPPORTED_LEGACY_ACTION') report.unsupportedActionCount++;
            if (outcome.reasonCode === 'ACTOR_IDENTITY_UNRESOLVED') report.unresolvedActorCount++;
          }
        }
        // Timestamps are counted per embedded event and per source document.
        for (const timestamp of timestamps) {
          if (!timestamp) continue;
          if (timestamp <= cutoff) {
            if (!report.earliestValidEventTimestamp || timestamp < report.earliestValidEventTimestamp) report.earliestValidEventTimestamp = timestamp;
            if (!report.latestValidEventTimestamp || timestamp > report.latestValidEventTimestamp) report.latestValidEventTimestamp = timestamp;
          }
        }
      }
      if (nextCursor.id === cursor.id && nextCursor.timestamp?.getTime() === cursor.timestamp?.getTime()) throw new Error(`Adapter pagination did not advance for ${adapter.sourceCollection}`);
      cursor = nextCursor;
    }
    const classified = Object.values(report.classifications).reduce((a, b) => a + b, 0);
    if (classified !== report.discoveredEventCount) throw new Error(`Classification reconciliation failed for ${adapter.sourceCollection}`);
    return report;
  }
}

export const historicalAuditDryRunService = new HistoricalAuditDryRunService();
