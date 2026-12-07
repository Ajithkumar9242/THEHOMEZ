import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/database/database.js';
import { AuditLogModel } from '../src/models/audit-log.model.js';
import { HistoricalAuditDryRunService } from '../src/services/audit/migration/audit-migration.dry-run.js';
import type { AdapterItemOutcome, IHistoricalAuditSourceAdapter, SourceCursor } from '../src/services/audit/migration/types.js';
import type { AuditProvenanceSourceCollection } from '@thehomez/shared-types';

const sources: AuditProvenanceSourceCollection[] = [
  'partner_audit_logs', 'customer_audit_logs', 'order_audit_logs', 'price_history',
  'partner_availability_history', 'partner_applications.auditHistory',
];
const collectionNames = [
  'audit_logs', 'audit_migration_checkpoints', 'audit_migration_quarantine',
  'partner_audit_logs', 'customer_audit_logs', 'order_audit_logs', 'price_history',
  'partner_availability_history', 'partner_applications',
];

async function snapshotCollections(): Promise<Record<string, { count: number; hash: string }>> {
  const result: Record<string, { count: number; hash: string }> = {};
  for (const name of collectionNames) {
    const digest = createHash('sha256');
    const cursor = mongoose.connection.db!.collection(name).find({}).sort({ _id: 1 });
    let count = 0;
    try {
      for await (const doc of cursor) {
        count++;
        digest.update(JSON.stringify(doc));
        digest.update('\n');
      }
    } finally {
      await cursor.close();
    }
    result[name] = { count, hash: digest.digest('hex') };
  }
  return result;
}

describe.skipIf(!(process.env.MONGODB_TEST_URI || process.env.TEST_MONGODB_URI))('AUD-4C Stage C read-only dry-run (isolated replica set required)', () => {
  beforeAll(async () => { await connectDatabase(undefined, { serverSelectionTimeoutMS: 30000 }); });
  afterAll(async () => { await disconnectDatabase(); });

  it('classifies all outcomes, paginates deterministically, repeats identically, and leaves database collections unchanged', async () => {
    const cutoff = new Date('2026-01-01T00:00:00.000Z');
    const seed = '6f0000000000000000000001';
    const actorId = '6f0000000000000000000002';
    const targetId = '6f0000000000000000000003';
    const mkEvent = (id: string, timestamp: Date, reason?: string) => ({
      status: 'MAPPED' as const, sourceCollection: 'partner_audit_logs' as const, sourceId: id,
      event: { action: 'PARTNER_STATUS_CHANGED' as const, actor: { id: actorId, type: 'STAFF' as const },
        target: { entityType: 'PARTNER' as const, entityId: targetId },
        changes: [{ field: 'status', oldValue: 'PENDING_VERIFICATION', newValue: 'ACTIVE' }], timestamp,
        ...(reason ? { reason } : {}), source: { collection: 'partner_audit_logs' as const, id } },
    });
    const matchId = '6f0000000000000000000011';
    const mismatchId = '6f0000000000000000000012';
    const quarantineMismatchId = '6f0000000000000000000021';
    const quarantineComparison = mkEvent(quarantineMismatchId, new Date('2025-01-04T00:00:00.000Z')).event;
    quarantineComparison.changes![0]!.newValue = 'SUSPENDED';
    const quarantine: AdapterItemOutcome = { status: 'QUARANTINE', sourceCollection: 'partner_audit_logs', sourceId: quarantineMismatchId, reasonCode: 'UNSUPPORTED_LEGACY_ACTION', failureCategory: 'ACTION_UNSUPPORTED', diagnostics: {}, comparisonEvent: quarantineComparison };
    const quarantineUncomparableId = '6f0000000000000000000022';
    const quarantineUncomparable: AdapterItemOutcome = { status: 'QUARANTINE', sourceCollection: 'partner_audit_logs', sourceId: quarantineUncomparableId, reasonCode: 'UNSUPPORTED_LEGACY_ACTION', failureCategory: 'ACTION_UNSUPPORTED', diagnostics: {} };
    const match = mkEvent(matchId, new Date('2025-01-01T00:00:00.000Z'));
    const mismatch = mkEvent(mismatchId, new Date('2025-01-02T00:00:00.000Z'));
    if (!(await AuditLogModel.exists({ 'source.collection': 'partner_audit_logs', 'source.id': matchId }))) {
      await AuditLogModel.create({ ...match.event, source: { collection: 'partner_audit_logs', id: matchId } });
    }
    if (!(await AuditLogModel.exists({ 'source.collection': 'partner_audit_logs', 'source.id': mismatchId }))) {
      await AuditLogModel.create({ ...mismatch.event, timestamp: new Date(mismatch.event.timestamp.getTime() + 1), source: { collection: 'partner_audit_logs', id: mismatchId } });
    }
    if (!(await AuditLogModel.exists({ 'source.collection': 'partner_audit_logs', 'source.id': quarantineMismatchId }))) {
      const canonical = mkEvent(quarantineMismatchId, new Date('2025-01-04T00:00:00.000Z'));
      await AuditLogModel.create({ ...canonical.event, source: { collection: 'partner_audit_logs', id: quarantineMismatchId } });
    }
    if (!(await AuditLogModel.exists({ 'source.collection': 'partner_audit_logs', 'source.id': quarantineUncomparableId }))) {
      const canonical = mkEvent(quarantineUncomparableId, new Date('2025-01-05T00:00:00.000Z'));
      await AuditLogModel.create({ ...canonical.event, source: { collection: 'partner_audit_logs', id: quarantineUncomparableId } });
    }

    const outcomes: AdapterItemOutcome[] = [
      mkEvent(seed, new Date('2025-01-03T00:00:00.000Z'), 'sensitive phone +919876543210'),
      quarantine,
      match, mismatch,
      quarantine,
      quarantineUncomparable,
      match, mkEvent(seed, new Date('2025-01-03T00:00:00.000Z')),
    ];
    const adapters: Partial<Record<AuditProvenanceSourceCollection, IHistoricalAuditSourceAdapter<any>>> = {};
    for (const source of sources) {
      adapters[source] = {
        sourceCollection: source,
        async fetchBatch(cursor: SourceCursor, size: number) {
          expect(size).toBe(1);
          if (cursor.id === 'batch-2') return { items: [{ n: 2, createdAt: new Date('2027-01-01T00:00:00.000Z'), auditHistory: [{ timestamp: new Date('2027-01-01T00:00:00.000Z') }] }], nextCursor: { timestamp: null, id: 'batch-3' } };
          if (cursor.id === 'batch-1') return { items: [{ n: 1, createdAt: cutoff, auditHistory: [] }], nextCursor: { timestamp: null, id: 'batch-2' } };
          if (cursor.id) return { items: [], nextCursor: cursor };
          return { items: [{ n: 0, createdAt: cutoff, auditHistory: source === 'partner_applications.auditHistory' ? [
            { timestamp: cutoff }, { timestamp: 'not-a-date' },
          ] : [] }], nextCursor: { timestamp: null, id: 'batch-1' } };
        },
        mapItem(item: { n: number }) {
          if (item.n === 2) return [mkEvent('6f0000000000000000000051', new Date('2027-01-01T00:00:00.000Z'))];
          if (item.n !== 0) return [];
          if (source === 'partner_audit_logs') return outcomes.slice(0, 2).concat(outcomes.slice(2));
          if (source === 'partner_applications.auditHistory') return [
            { status: 'QUARANTINE', sourceCollection: source, sourceId: 'missing_id:parent:0', reasonCode: 'MISSING_EMBEDDED_SUBDOCUMENT_ID', failureCategory: 'EMBEDDED_SUBDOC_ID_MISSING', diagnostics: {} },
            { status: 'QUARANTINE', sourceCollection: source, sourceId: '6f0000000000000000000042', reasonCode: 'INVALID_TIMESTAMP', failureCategory: 'TIMESTAMP_INVALID', diagnostics: {} },
          ];
          return [{
            status: 'QUARANTINE', sourceCollection: source, sourceId: `6f00000000000000000000${sources.indexOf(source) + 30}`,
            reasonCode: source === 'partner_availability_history' ? 'ACTOR_IDENTITY_UNRESOLVED' : 'UNSUPPORTED_LEGACY_ACTION',
            failureCategory: source === 'partner_availability_history' ? 'ACTOR_MISSING' : 'ACTION_UNSUPPORTED', diagnostics: {},
          }];
        },
      };
    }

    const before = await snapshotCollections();
    const service = new HistoricalAuditDryRunService(adapters);
    const first = await service.run({ cutoffTimestamp: cutoff, batchSize: 1 });
    const second = await service.run({ cutoffTimestamp: cutoff, batchSize: 1 });
    expect(second).toEqual(first);
    expect(first.sources).toHaveLength(6);
    const partner = first.sources.find((entry) => entry.sourceCollection === 'partner_audit_logs')!;
    expect(partner.discoveredEventCount).toBe(8);
    expect(partner.classifications).toEqual({ ELIGIBLE: 1, ALREADY_CANONICAL_MATCH: 0, PROVENANCE_INTEGRITY_ANOMALY: 2, QUARANTINE_REQUIRED: 2, DUPLICATE_SOURCE_IDENTITY: 3 });
    expect(partner.canonicalProvenanceMatchCount).toBe(0);
    expect(partner.canonicalProvenanceMismatchCount).toBe(1);
    expect(partner.canonicalProvenanceMismatchAlsoPresent).toBe(1);
    expect(partner.canonicalProvenanceNotComparableAlsoPresent).toBe(1);
    expect(partner.canonicalEquivalenceDiagnostics.PARTIAL_EQUIVALENCE).toBeGreaterThan(0);
    expect(partner.canonicalEquivalenceDiagnostics.COMPARABLE_FIELD_MISMATCH).toBe(2);
    expect(partner.unsupportedActionCount).toBe(3);
    expect(partner.unresolvedActorCount).toBe(0);
    expect(partner.missingNullInvalidTimestampCount).toBe(0);
    expect(partner.paginationComplete).toBe(true);
    expect(partner.batchesProcessed).toBe(3);
    expect(partner.maxBatchItemCount).toBe(1);
    expect(Object.values(partner.classifications).reduce((a, b) => a + b, 0)).toBe(partner.discoveredEventCount);
    expect(first.aggregate.discoveredEventCount).toBe(14);
    expect(first.aggregate.classifications).toEqual({ ELIGIBLE: 1, ALREADY_CANONICAL_MATCH: 0, PROVENANCE_INTEGRITY_ANOMALY: 2, QUARANTINE_REQUIRED: 8, DUPLICATE_SOURCE_IDENTITY: 3 });
    expect(first.aggregate.unresolvedActorCount).toBe(1);
    expect(first.aggregate.missingNullInvalidTimestampCount).toBe(1);
    expect(first.sources.every((entry) => entry.discoveredEventCount > 0 && entry.paginationComplete)).toBe(true);
    expect(JSON.stringify(first)).not.toContain('+919876543210');
    expect(JSON.stringify(first)).not.toContain('sensitive phone');
    const after = await snapshotCollections();
    expect(after).toEqual(before);
    console.info('[AUD-4C zero-write evidence]', JSON.stringify({ before, after }));
  });

  it('scans all six production adapters read-only and reconciles each per-source report', async () => {
    const before = await snapshotCollections();
    const cutoffTimestamp = new Date('2030-01-01T00:00:00.000Z');
    const service = new HistoricalAuditDryRunService();
    const report = await service.run({ cutoffTimestamp, batchSize: 2 });
    expect(await service.run({ cutoffTimestamp, batchSize: 2 })).toEqual(report);
    expect(report.sources.map((source) => source.sourceCollection)).toEqual(sources);
    for (const source of report.sources) {
      expect(source.cutoffTimestamp).toEqual(cutoffTimestamp);
      expect(source.paginationComplete).toBe(true);
      expect(source.maxBatchItemCount).toBeLessThanOrEqual(source.configuredBatchSize);
      expect(Object.values(source.classifications).reduce((total, count) => total + count, 0)).toBe(source.discoveredEventCount);
    }
    expect(report.aggregate.discoveredEventCount).toBe(report.sources.reduce((total, source) => total + source.discoveredEventCount, 0));
    for (const classification of ['ELIGIBLE', 'ALREADY_CANONICAL_MATCH', 'PROVENANCE_INTEGRITY_ANOMALY', 'QUARANTINE_REQUIRED', 'DUPLICATE_SOURCE_IDENTITY'] as const) {
      expect(report.aggregate.classifications[classification]).toBe(report.sources.reduce((total, source) => total + source.classifications[classification], 0));
    }
    for (const diagnostic of ['COMPLETE_EQUIVALENCE', 'PARTIAL_EQUIVALENCE', 'COMPARABLE_FIELD_MISMATCH', 'UNCOMPARABLE_EVENT'] as const) {
      expect(report.aggregate.canonicalEquivalenceDiagnostics[diagnostic]).toBe(report.sources.reduce((total, source) => total + source.canonicalEquivalenceDiagnostics[diagnostic], 0));
    }
    expect(report.aggregate.canonicalProvenanceMismatchAlsoPresent).toBe(report.sources.reduce((total, source) => total + source.canonicalProvenanceMismatchAlsoPresent, 0));
    const after = await snapshotCollections();
    expect(after).toEqual(before);
    console.info('[AUD-4C default-adapter reconciliation]', JSON.stringify(report.sources.map(({ sourceCollection, discoveredEventCount, classifications, missingNullInvalidTimestampCount, unsupportedActionCount, unresolvedActorCount, batchesProcessed, maxBatchItemCount }) => ({ sourceCollection, discoveredEventCount, classifications, missingNullInvalidTimestampCount, unsupportedActionCount, unresolvedActorCount, batchesProcessed, maxBatchItemCount }))));
    console.info('[AUD-4C default-adapter zero-write evidence]', JSON.stringify({ before, after }));
  });
});
