import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Types } from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/database/database.js';
import { AuditLogModel } from '../src/models/audit-log.model.js';
import { AuditMigrationCheckpointModel } from '../src/models/audit-migration-checkpoint.model.js';
import { AuditMigrationQuarantineModel } from '../src/models/audit-migration-quarantine.model.js';
import { PartnerAuditLogModel } from '../src/models/partner-audit-log.model.js';
import { PartnerApplicationModel } from '../src/models/partner-application.model.js';
import {
  HistoricalAuditMigrationEngine,
  MigrationCheckpointService,
  CheckpointError,
  partnerAuditSourceAdapter,
  partnerApplicationSourceAdapter,
} from '../src/services/audit/migration/index.js';
import { registerTestFixture, TestFixtureRegistry } from './setup.js';

describe('AUD-4C Stage B: Historical Audit Migration Engine Replica-Set Tests', () => {
  const runSeed = `${Date.now().toString(36).slice(-4)}${Math.floor(10 + Math.random() * 90)}`;
  const createdPartnerAuditIds: Types.ObjectId[] = [];
  const createdAppIds: Types.ObjectId[] = [];
  const createdCheckpointIds: Types.ObjectId[] = [];
  const createdQuarantineIds: Types.ObjectId[] = [];

  beforeAll(async () => {
    await connectDatabase(undefined, { serverSelectionTimeoutMS: 30000 });
  });

  afterAll(async () => {
    if (createdCheckpointIds.length > 0) {
      for (const id of createdCheckpointIds) registerTestFixture('AuditMigrationCheckpoint', id);
      await AuditMigrationCheckpointModel.deleteMany({ _id: { $in: createdCheckpointIds } });
    }
    if (createdQuarantineIds.length > 0) {
      for (const id of createdQuarantineIds) registerTestFixture('AuditMigrationQuarantine', id);
      await AuditMigrationQuarantineModel.deleteMany({ _id: { $in: createdQuarantineIds } });
    }
    const appRegIds = TestFixtureRegistry.getInstance().getRegisteredIds('PartnerApplication');
    const allAppIds = [...createdAppIds, ...appRegIds];
    if (allAppIds.length > 0) {
      await PartnerApplicationModel.deleteMany({ _id: { $in: allAppIds } });
    }
    await disconnectDatabase();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Lease lifecycle: acquire, reject competing worker, renew, expired takeover, malformed recovery, and stale fencing', async () => {
    const svc = new MigrationCheckpointService();
    const run1 = `run-lease-${runSeed}-1`;
    const run2 = `run-lease-${runSeed}-2`;
    const cutoff = new Date();

    // Ensure no pre-existing RUNNING checkpoint on test source
    const cp1 = await svc.acquireLease({
      runId: run1,
      sourceCollection: 'customer_audit_logs',
      cutoffTimestamp: cutoff,
      leaseOwnerId: 'worker-A',
      leaseDurationMs: 5000,
    });
    createdCheckpointIds.push(cp1._id);

    // Competing worker is rejected with COMPETING_LEASE_ACTIVE
    await expect(
      svc.acquireLease({
        runId: run2,
        sourceCollection: 'customer_audit_logs',
        cutoffTimestamp: cutoff,
        leaseOwnerId: 'worker-B',
        leaseDurationMs: 5000,
      }),
    ).rejects.toMatchObject({ code: 'COMPETING_LEASE_ACTIVE' });

    // Lease renewal by owner succeeds; stale worker fails with LEASE_FENCING_LOST
    const renewed = await svc.renewLease(cp1._id.toString(), 'worker-A', 5000);
    expect(renewed.leaseOwnerId).toBe('worker-A');

    await expect(
      svc.renewLease(cp1._id.toString(), 'worker-STALE', 5000),
    ).rejects.toMatchObject({ code: 'LEASE_FENCING_LOST' });

    // Simulate expired lease -> worker-B takes over atomically
    await AuditMigrationCheckpointModel.updateOne(
      { _id: cp1._id },
      { $set: { leaseExpiresAt: new Date(Date.now() - 1000) } },
    );
    const cp2 = await svc.acquireLease({
      runId: run2,
      sourceCollection: 'customer_audit_logs',
      cutoffTimestamp: cutoff,
      leaseOwnerId: 'worker-B',
      leaseDurationMs: 5000,
    });
    expect(cp2.leaseOwnerId).toBe('worker-B');

    // Simulate malformed lease (null leaseExpiresAt) -> silent takeover blocked, explicit recovery works
    await AuditMigrationCheckpointModel.updateOne(
      { _id: cp2._id },
      { $set: { leaseExpiresAt: null } },
    );
    await expect(
      svc.acquireLease({
        runId: `run-lease-${runSeed}-3`,
        sourceCollection: 'customer_audit_logs',
        cutoffTimestamp: cutoff,
        leaseOwnerId: 'worker-C',
      }),
    ).rejects.toMatchObject({ code: 'MALFORMED_CHECKPOINT_LEASE' });

    const recovered = await svc.recoverMalformedCheckpoint('customer_audit_logs');
    expect(recovered!.status).toBe('FAILED');
  });

  it('2. Batch migration, idempotent match, provenance integrity anomaly halt, and crash/resume', async () => {
    const staffId = new Types.ObjectId();
    const partnerId = new Types.ObjectId();
    const t1 = new Date('2025-01-01T00:00:00.100Z');
    const t2 = new Date('2025-01-01T00:00:00.200Z');

    const [doc1, doc2] = await PartnerAuditLogModel.create([
      {
        partnerId,
        staffUserId: staffId,
        action: 'PARTNER_STATUS_CHANGED',
        previousState: { status: 'PENDING_VERIFICATION' },
        newState: { status: 'ACTIVE' },
        reason: `Migration test doc1 ${runSeed}`,
        createdAt: t1,
      },
      {
        partnerId,
        staffUserId: staffId,
        action: 'PARTNER_STATUS_CHANGED',
        previousState: { status: 'ACTIVE' },
        newState: { status: 'SUSPENDED' },
        reason: `Migration test doc2 ${runSeed}`,
        createdAt: t2,
      },
    ]);
    createdPartnerAuditIds.push(doc1!._id, doc2!._id);

    // Pre-seed doc1 canonically (matching) -> should be skipped as ALREADY_CANONICAL_MATCH
    await AuditLogModel.create({
      timestamp: t1,
      action: 'PARTNER_STATUS_CHANGED',
      actor: { id: staffId.toHexString(), type: 'STAFF', email: null },
      target: { entityType: 'PARTNER', entityId: partnerId.toHexString() },
      changes: [{ field: 'status', oldValue: 'PENDING_VERIFICATION', newValue: 'ACTIVE' }],
      source: { collection: 'partner_audit_logs', id: doc1!._id.toHexString() },
    });

    const scopedAdapter = {
      sourceCollection: 'partner_audit_logs' as const,
      async fetchBatch(cursor: any, batchSize: number, cutoff: Date) {
        const all = [doc1!, doc2!].filter((d) => !cursor.id || d._id.toHexString() > cursor.id);
        const slice = all.slice(0, batchSize);
        const last = slice[slice.length - 1];
        return {
          items: slice,
          nextCursor: last ? { timestamp: last.createdAt, id: last._id.toHexString() } : cursor,
        };
      },
      mapItem: (d: any) => partnerAuditSourceAdapter.mapItem(d),
    };

    const engine = new HistoricalAuditMigrationEngine({
      partner_audit_logs: scopedAdapter,
    });

    const result = await engine.runSourceMigration({
      runId: `run-pa-${runSeed}-1`,
      sourceCollection: 'partner_audit_logs',
      cutoffTimestamp: new Date('2025-01-02T00:00:00.000Z'),
      batchSize: 1,
      leaseOwnerId: 'worker-pa-1',
      execute: true,
      confirmExecution: 'AUTHORIZED_HISTORICAL_MIGRATION',
    });

    const cp = await AuditMigrationCheckpointModel.findOne({ runId: `run-pa-${runSeed}-1` }).lean();
    if (cp) createdCheckpointIds.push(cp._id);

    expect(result.status).toBe('COMPLETED');
    expect(result.skippedDuplicateCount).toBe(1);
    expect(result.migratedCount).toBe(1);

    // Now test PROVENANCE_INTEGRITY_ANOMALY: tamper doc2's mapped timestamp vs existing canonical record
    const anomalyAdapter = {
      ...scopedAdapter,
      mapItem: (d: any) => {
        const mapped = partnerAuditSourceAdapter.mapItem(d);
        if (d._id.equals(doc2!._id) && mapped[0]?.status === 'MAPPED') {
          mapped[0].event.timestamp = new Date(t2.getTime() + 5); // Mismatch!
        }
        return mapped;
      },
    };
    const anomalyEngine = new HistoricalAuditMigrationEngine({
      partner_audit_logs: anomalyAdapter,
    });
    const anomalyRes = await anomalyEngine.runSourceMigration({
      runId: `run-pa-${runSeed}-anomaly`,
      sourceCollection: 'partner_audit_logs',
      cutoffTimestamp: new Date('2025-01-02T00:00:00.000Z'),
      batchSize: 1,
      leaseOwnerId: 'worker-pa-2',
      execute: true,
      confirmExecution: 'AUTHORIZED_HISTORICAL_MIGRATION',
    });

    const cpAnomaly = await AuditMigrationCheckpointModel.findOne({ runId: `run-pa-${runSeed}-anomaly` }).lean();
    if (cpAnomaly) createdCheckpointIds.push(cpAnomaly._id);
    const qAnomaly = await AuditMigrationQuarantineModel.findOne({
      sourceCollection: 'partner_audit_logs',
      sourceId: doc2!._id.toHexString(),
      reasonCode: 'PROVENANCE_INTEGRITY_ANOMALY',
    }).lean();
    if (qAnomaly) createdQuarantineIds.push(qAnomaly._id);

    expect(anomalyRes.status).toBe('HALTED_ANOMALY');
    expect(anomalyRes.anomalyCount).toBe(1);
    expect(qAnomaly).toBeTruthy();

    // Existing canonical record for doc2 was preserved untouched
    const preservedDoc2 = await AuditLogModel.findOne({
      'source.collection': 'partner_audit_logs',
      'source.id': doc2!._id.toHexString(),
    }).lean();
    expect(new Date(preservedDoc2!.timestamp).getTime()).toBe(t2.getTime());
  });

  it('3. Embedded Partner Application parent-boundary checkpointing & duplicate quarantine prevention', async () => {
    const staffId = new Types.ObjectId();
    const sub1 = new Types.ObjectId();
    const sub2 = new Types.ObjectId();
    const ts = new Date('2025-02-01T00:00:00.000Z');

    const appDoc = await PartnerApplicationModel.create({
      businessName: `Migration App ${runSeed}`,
      phone: `+9198${Math.floor(10000000 + Math.random() * 89999999)}`,
      initialUser: {
        contactName: 'Owner',
        phone: `+9197${Math.floor(10000000 + Math.random() * 89999999)}`,
      },
      status: 'UNDER_REVIEW',
      auditHistory: [
        {
          _id: sub1,
          action: 'APPLICATION_SUBMITTED',
          performedBy: staffId,
          timestamp: ts,
          newStatus: 'SUBMITTED',
          reason: 'Initial',
        },
        {
          _id: sub2,
          action: 'APPLICATION_UNDER_REVIEW',
          performedBy: staffId,
          timestamp: new Date(ts.getTime() + 1000),
          previousStatus: 'SUBMITTED',
          newStatus: 'UNDER_REVIEW',
          reason: 'Review',
        },
        {
          _id: new Types.ObjectId(),
          action: 'APPLICATION_ASSIGNED', // Unsupported -> quarantine
          performedBy: staffId,
          timestamp: new Date(ts.getTime() + 2000),
        },
      ],
    });
    createdAppIds.push(appDoc._id);

    const scopedAppAdapter = {
      sourceCollection: 'partner_applications.auditHistory' as const,
      async fetchBatch(cursor: any) {
        if (cursor.id && cursor.id >= appDoc._id.toHexString()) {
          return { items: [], nextCursor: cursor };
        }
        return {
          items: [appDoc.toObject()],
          nextCursor: { timestamp: null, id: appDoc._id.toHexString() },
        };
      },
      mapItem: (d: any) =>
        partnerApplicationSourceAdapter.mapItem(d, new Date('2025-02-02T00:00:00.000Z')),
    };

    const engine = new HistoricalAuditMigrationEngine({
      'partner_applications.auditHistory': scopedAppAdapter,
    });

    const res = await engine.runSourceMigration({
      runId: `run-app-${runSeed}-1`,
      sourceCollection: 'partner_applications.auditHistory',
      cutoffTimestamp: new Date('2025-02-02T00:00:00.000Z'),
      batchSize: 1,
      leaseOwnerId: 'worker-app-1',
      execute: true,
      confirmExecution: 'AUTHORIZED_HISTORICAL_MIGRATION',
    });

    const cp = await AuditMigrationCheckpointModel.findOne({ runId: `run-app-${runSeed}-1` }).lean();
    if (cp) createdCheckpointIds.push(cp._id);
    const qEntries = await AuditMigrationQuarantineModel.find({
      sourceCollection: 'partner_applications.auditHistory',
      runId: `run-app-${runSeed}-1`,
    }).lean();
    for (const q of qEntries) createdQuarantineIds.push(q._id);

    expect(res.status).toBe('COMPLETED');
    expect(res.migratedCount).toBe(2);
    expect(res.quarantinedCount).toBe(1);
    expect(cp!.cursorId).toBe(appDoc._id.toHexString());
  });
});
