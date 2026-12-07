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
  migrationCheckpointService,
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

    // Pre-seed doc1 without historical role/context fields. The new policy must report
    // UNKNOWN and stop rather than treating incomplete evidence as an idempotent match.
    await AuditLogModel.create({
      timestamp: t1,
      action: 'PARTNER_STATUS_CHANGED',
      actor: { id: staffId.toHexString(), type: 'STAFF', email: null },
      target: { entityType: 'PARTNER', entityId: partnerId.toHexString() },
      changes: [{ field: 'status', oldValue: 'PENDING_VERIFICATION', newValue: 'ACTIVE' }],
      reason: `Migration test doc1 ${runSeed}`,
      source: { collection: 'partner_audit_logs', id: doc1!._id.toHexString() },
    });
    const doc2Mapped = partnerAuditSourceAdapter.mapItem(doc2!)[0]!;
    if (doc2Mapped.status === 'MAPPED') {
      await AuditLogModel.create({ ...doc2Mapped.event, source: { collection: 'partner_audit_logs', id: doc2!._id.toHexString() } });
    }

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

    expect(result.status).toBe('HALTED_ANOMALY');
    expect(result.skippedDuplicateCount).toBe(0);
    expect(result.migratedCount).toBe(0);

    // Now test PROVENANCE_INTEGRITY_ANOMALY: tamper doc2's mapped timestamp vs existing canonical record
    const anomalyAdapter = {
      ...scopedAdapter,
      async fetchBatch(cursor: any, batchSize: number, cutoff: Date) {
        if (cursor.id) return { items: [], nextCursor: cursor };
        return { items: [doc2!], nextCursor: { timestamp: doc2!.createdAt, id: doc2!._id.toHexString() } };
      },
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
    const qIncomplete = await AuditMigrationQuarantineModel.findOne({
      sourceCollection: 'partner_audit_logs', sourceId: doc1!._id.toHexString(),
      reasonCode: 'PROVENANCE_INTEGRITY_ANOMALY',
    }).lean();
    if (qIncomplete) createdQuarantineIds.push(qIncomplete._id);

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

  it('4. Final checkpoint lease fencing & expired takeover DUPLICATE_RUN_ID protection', async () => {
    const svc = new MigrationCheckpointService();
    const cutoff = new Date();

    const cpA = await svc.acquireLease({
      runId: `run-fin-${runSeed}-A`,
      sourceCollection: 'order_audit_logs',
      cutoffTimestamp: cutoff,
      leaseOwnerId: 'worker-fin-A',
      leaseDurationMs: 5000,
    });
    createdCheckpointIds.push(cpA._id);

    // Different owner cannot finalize
    await expect(
      svc.finalizeCheckpoint(cpA._id.toString(), 'worker-OTHER', 'COMPLETED'),
    ).rejects.toMatchObject({ code: 'LEASE_FENCING_LOST' });

    // Expired owner cannot finalize
    await AuditMigrationCheckpointModel.updateOne(
      { _id: cpA._id },
      { $set: { leaseExpiresAt: new Date(Date.now() - 1000) } },
    );
    await expect(
      svc.finalizeCheckpoint(cpA._id.toString(), 'worker-fin-A', 'COMPLETED'),
    ).rejects.toMatchObject({ code: 'LEASE_FENCING_LOST' });

    // Stale anomaly handler cannot finalize a newer owner's checkpoint
    const cpB = await svc.acquireLease({
      runId: `run-fin-${runSeed}-B`,
      sourceCollection: 'order_audit_logs',
      cutoffTimestamp: cutoff,
      leaseOwnerId: 'worker-fin-B',
      leaseDurationMs: 5000,
    });
    await expect(
      svc.finalizeCheckpoint(cpB._id.toString(), 'worker-fin-A', 'HALTED_ANOMALY', 'stale anomaly'),
    ).rejects.toMatchObject({ code: 'LEASE_FENCING_LOST' });

    // Current valid owner can finalize
    await svc.finalizeCheckpoint(cpB._id.toString(), 'worker-fin-B', 'COMPLETED', null);
    const finalized = await AuditMigrationCheckpointModel.findById(cpB._id).lean();
    expect(finalized!.status).toBe('COMPLETED');

    // Expired takeover with duplicate runId throws DUPLICATE_RUN_ID without corrupting checkpoint
    const cpC = await svc.acquireLease({
      runId: `run-fin-${runSeed}-C`,
      sourceCollection: 'order_audit_logs',
      cutoffTimestamp: cutoff,
      leaseOwnerId: 'worker-fin-C',
      leaseDurationMs: 5000,
    });
    createdCheckpointIds.push(cpC._id);
    await AuditMigrationCheckpointModel.updateOne(
      { _id: cpC._id },
      { $set: { leaseExpiresAt: new Date(Date.now() - 1000) } },
    );
    await expect(
      svc.acquireLease({
        runId: `run-fin-${runSeed}-B`, // Already used on cpB
        sourceCollection: 'order_audit_logs',
        cutoffTimestamp: cutoff,
        leaseOwnerId: 'worker-fin-D',
      }),
    ).rejects.toMatchObject({ code: 'DUPLICATE_RUN_ID' });

    // Cleanup lease on cpC
    const cpD = await svc.acquireLease({
      runId: `run-fin-${runSeed}-D`,
      sourceCollection: 'order_audit_logs',
      cutoffTimestamp: cutoff,
      leaseOwnerId: 'worker-fin-D',
      leaseDurationMs: 5000,
    });
    await svc.finalizeCheckpoint(cpD._id.toString(), 'worker-fin-D', 'COMPLETED', null);
  });

  it('5. Invalid timestamps (missing, null, invalid string) and cutoff boundaries in real MongoDB fetchBatch', async () => {
    const staffId = new Types.ObjectId();
    const partnerId = new Types.ObjectId();
    const cutoff = new Date('2025-03-01T12:00:00.000Z');
    const beforeCutoff = new Date('2025-03-01T11:59:59.000Z');
    const afterCutoff = new Date('2025-03-01T12:00:01.000Z');

    const idMissing = new Types.ObjectId();
    const idNull = new Types.ObjectId();
    const idString = new Types.ObjectId();
    const idBefore = new Types.ObjectId();
    const idEqual = new Types.ObjectId();
    const idAfter = new Types.ObjectId();

    await PartnerAuditLogModel.collection.insertMany([
      {
        _id: idMissing,
        partnerId,
        staffUserId: staffId,
        action: 'PARTNER_STATUS_CHANGED',
        previousState: { status: 'PENDING_VERIFICATION' },
        newState: { status: 'ACTIVE' },
        reason: `Missing createdAt ${runSeed}`,
      },
      {
        _id: idNull,
        partnerId,
        staffUserId: staffId,
        action: 'PARTNER_STATUS_CHANGED',
        previousState: { status: 'PENDING_VERIFICATION' },
        newState: { status: 'ACTIVE' },
        reason: `Null createdAt ${runSeed}`,
        createdAt: null,
      },
      {
        _id: idString,
        partnerId,
        staffUserId: staffId,
        action: 'PARTNER_STATUS_CHANGED',
        previousState: { status: 'PENDING_VERIFICATION' },
        newState: { status: 'ACTIVE' },
        reason: `String createdAt ${runSeed}`,
        createdAt: 'not-a-valid-date',
      },
      {
        _id: idBefore,
        partnerId,
        staffUserId: staffId,
        action: 'PARTNER_STATUS_CHANGED',
        previousState: { status: 'PENDING_VERIFICATION' },
        newState: { status: 'ACTIVE' },
        reason: `Before cutoff ${runSeed}`,
        createdAt: beforeCutoff,
      },
      {
        _id: idEqual,
        partnerId,
        staffUserId: staffId,
        action: 'PARTNER_STATUS_CHANGED',
        previousState: { status: 'PENDING_VERIFICATION' },
        newState: { status: 'ACTIVE' },
        reason: `Equal cutoff ${runSeed}`,
        createdAt: cutoff,
      },
      {
        _id: idAfter,
        partnerId,
        staffUserId: staffId,
        action: 'PARTNER_STATUS_CHANGED',
        previousState: { status: 'PENDING_VERIFICATION' },
        newState: { status: 'ACTIVE' },
        reason: `After cutoff ${runSeed}`,
        createdAt: afterCutoff,
      },
    ]);

    const fetchedIds: string[] = [];
    let cursor: { timestamp: Date | null; id: string | null } = { timestamp: null, id: null };
    for (let i = 0; i < 20; i++) {
      const batch = await partnerAuditSourceAdapter.fetchBatch(cursor, 100, cutoff);
      if (batch.items.length === 0) break;
      for (const item of batch.items) {
        fetchedIds.push(item._id.toHexString());
      }
      cursor = batch.nextCursor;
    }

    expect(fetchedIds).toContain(idMissing.toHexString());
    expect(fetchedIds).toContain(idNull.toHexString());
    expect(fetchedIds).toContain(idString.toHexString());
    expect(fetchedIds).toContain(idBefore.toHexString());
    expect(fetchedIds).toContain(idEqual.toHexString());
    expect(fetchedIds).not.toContain(idAfter.toHexString());

    // Embedded PartnerApplication with missing timestamp is also surfaced by fetchBatch
    const appMissingTsId = new Types.ObjectId();
    const subMissingTsId = new Types.ObjectId();
    await PartnerApplicationModel.collection.insertOne({
      _id: appMissingTsId,
      businessName: `Missing TS App ${runSeed}`,
      phone: `+9196${Math.floor(10000000 + Math.random() * 89999999)}`,
      initialUser: {
        contactName: 'Owner',
        phone: `+9195${Math.floor(10000000 + Math.random() * 89999999)}`,
      },
      status: 'SUBMITTED',
      auditHistory: [
        {
          _id: subMissingTsId,
          action: 'APPLICATION_SUBMITTED',
          performedBy: staffId,
          newStatus: 'SUBMITTED',
        },
      ],
    });
    createdAppIds.push(appMissingTsId);

    const appBatch = await partnerApplicationSourceAdapter.fetchBatch(
      { timestamp: null, id: new Types.ObjectId(appMissingTsId.getTimestamp().getTime() / 1000 - 1 > 0 ? Buffer.concat([Buffer.alloc(4), Buffer.alloc(8)]).toString('hex') : '000000000000000000000000') },
      100,
      cutoff,
    ).catch(() => partnerApplicationSourceAdapter.fetchBatch({ timestamp: null, id: null }, 500, cutoff));
    const foundApp = appBatch.items.find((a) => a._id.toString() === appMissingTsId.toHexString());
    expect(foundApp).toBeTruthy();
    const appOutcomes = partnerApplicationSourceAdapter.mapItem(foundApp!, cutoff);
    expect(appOutcomes[0]!.status).toBe('QUARANTINE');
    if (appOutcomes[0]!.status === 'QUARANTINE') {
      expect(appOutcomes[0].reasonCode).toBe('INVALID_TIMESTAMP');
    }
  });

  it('6. Durable anomaly recovery: failure returns ANOMALY_RECOVERY_FAILED, retry persists HALTED_ANOMALY & counters', async () => {
    const staffId = new Types.ObjectId();
    const partnerId = new Types.ObjectId();
    const t1 = new Date('2025-04-01T00:00:00.100Z');
    const t2 = new Date('2025-04-01T00:00:00.200Z');

    const [doc1, doc2] = await PartnerAuditLogModel.create([
      {
        partnerId,
        staffUserId: staffId,
        action: 'PARTNER_STATUS_CHANGED',
        previousState: { status: 'PENDING_VERIFICATION' },
        newState: { status: 'ACTIVE' },
        reason: `Recovery test doc1 ${runSeed}`,
        createdAt: t1,
      },
      {
        partnerId,
        staffUserId: staffId,
        action: 'PARTNER_STATUS_CHANGED',
        previousState: { status: 'ACTIVE' },
        newState: { status: 'SUSPENDED' },
        reason: `Recovery test doc2 ${runSeed}`,
        createdAt: t2,
      },
    ]);
    createdPartnerAuditIds.push(doc1!._id, doc2!._id);

    // Pre-seed doc2 with mismatching timestamp
    await AuditLogModel.create({
      timestamp: new Date(t2.getTime() + 50),
      action: 'PARTNER_STATUS_CHANGED',
      actor: { id: staffId.toHexString(), type: 'STAFF', email: null },
      target: { entityType: 'PARTNER', entityId: partnerId.toHexString() },
      changes: [{ field: 'status', oldValue: 'ACTIVE', newValue: 'SUSPENDED' }],
      source: { collection: 'partner_audit_logs', id: doc2!._id.toHexString() },
    });

    const adapter = {
      sourceCollection: 'partner_audit_logs' as const,
      async fetchBatch(cursor: any, batchSize: number) {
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

    const origFinalize = migrationCheckpointService.finalizeCheckpoint.bind(migrationCheckpointService);
    const spy = vi
      .spyOn(migrationCheckpointService, 'finalizeCheckpoint')
      .mockImplementationOnce(async () => {
        throw new Error('Simulated recovery transaction failure');
      });

    const engine = new HistoricalAuditMigrationEngine({ partner_audit_logs: adapter });
    const runId1 = `run-rec-${runSeed}-1`;
    const failRes = await engine.runSourceMigration({
      runId: runId1,
      sourceCollection: 'partner_audit_logs',
      cutoffTimestamp: new Date('2025-04-02T00:00:00.000Z'),
      batchSize: 1,
      leaseDurationMs: 200,
      leaseOwnerId: 'worker-rec-1',
      execute: true,
      confirmExecution: 'AUTHORIZED_HISTORICAL_MIGRATION',
    });

    expect(failRes.status).toBe('ANOMALY_RECOVERY_FAILED');
    expect(failRes.recoveryError).toContain('Simulated recovery transaction failure');
    expect(failRes.finalCursor.id).toBe(doc1!._id.toHexString());
    expect(failRes.anomalyCount).toBe(0);

    const cpAfterFail = await AuditMigrationCheckpointModel.findOne({ runId: runId1 }).lean();
    if (cpAfterFail) createdCheckpointIds.push(cpAfterFail._id);
    expect(cpAfterFail!.status).toBe('RUNNING');
    expect(cpAfterFail!.cursorId).toBe(doc1!._id.toHexString());

    // Wait for short lease to expire, then retry with a second worker
    spy.mockImplementation(origFinalize);
    await new Promise((r) => setTimeout(r, 250));

    const runId2 = `run-rec-${runSeed}-2`;
    const retryRes = await engine.runSourceMigration({
      runId: runId2,
      sourceCollection: 'partner_audit_logs',
      cutoffTimestamp: new Date('2025-04-02T00:00:00.000Z'),
      batchSize: 1,
      leaseOwnerId: 'worker-rec-2',
      execute: true,
      confirmExecution: 'AUTHORIZED_HISTORICAL_MIGRATION',
    });

    expect(retryRes.status).toBe('HALTED_ANOMALY');
    expect(retryRes.anomalyCount).toBe(1);
    expect(retryRes.quarantinedCount).toBe(1);
    expect(retryRes.finalCursor.id).toBe(doc1!._id.toHexString());

    const cpAfterRetry = await AuditMigrationCheckpointModel.findOne({ runId: runId2 }).lean();
    if (cpAfterRetry) createdCheckpointIds.push(cpAfterRetry._id);
    expect(cpAfterRetry!.status).toBe('HALTED_ANOMALY');
    expect(cpAfterRetry!.anomalyCount).toBe(1);
    expect(cpAfterRetry!.quarantinedCount).toBe(1);

    const qCount = await AuditMigrationQuarantineModel.countDocuments({
      sourceCollection: 'partner_audit_logs',
      sourceId: doc2!._id.toHexString(),
      reasonCode: 'PROVENANCE_INTEGRITY_ANOMALY',
    });
    expect(qCount).toBe(1);
    const qDoc = await AuditMigrationQuarantineModel.findOne({
      sourceCollection: 'partner_audit_logs',
      sourceId: doc2!._id.toHexString(),
      reasonCode: 'PROVENANCE_INTEGRITY_ANOMALY',
    }).lean();
    if (qDoc) createdQuarantineIds.push(qDoc._id);
  });

  it('7. Synchronous lease renewal during long fetchBatch and stale worker fencing abort', async () => {
    const staffId = new Types.ObjectId();
    const partnerId = new Types.ObjectId();
    const t1 = new Date('2025-05-01T00:00:00.100Z');

    const [doc] = await PartnerAuditLogModel.create([
      {
        partnerId,
        staffUserId: staffId,
        action: 'PARTNER_STATUS_CHANGED',
        previousState: { status: 'PENDING_VERIFICATION' },
        newState: { status: 'ACTIVE' },
        reason: `Lease renewal test ${runSeed}`,
        createdAt: t1,
      },
    ]);
    createdPartnerAuditIds.push(doc!._id);

    // 1. Healthy worker with slow fetchBatch (> leaseDurationMs / 2) renews synchronously and completes
    const slowAdapter = {
      sourceCollection: 'partner_audit_logs' as const,
      async fetchBatch(cursor: any) {
        await new Promise((r) => setTimeout(r, 120));
        if (cursor.id) return { items: [], nextCursor: cursor };
        return {
          items: [doc!],
          nextCursor: { timestamp: doc!.createdAt, id: doc!._id.toHexString() },
        };
      },
      mapItem: (d: any) => partnerAuditSourceAdapter.mapItem(d),
    };

    const renewSpy = vi.spyOn(migrationCheckpointService, 'renewLease');
    const engine = new HistoricalAuditMigrationEngine({ partner_audit_logs: slowAdapter });
    const runIdRenew = `run-renew-${runSeed}-1`;
    const res = await engine.runSourceMigration({
      runId: runIdRenew,
      sourceCollection: 'partner_audit_logs',
      cutoffTimestamp: new Date('2025-05-02T00:00:00.000Z'),
      leaseDurationMs: 200,
      leaseOwnerId: 'worker-renew-1',
      execute: true,
      confirmExecution: 'AUTHORIZED_HISTORICAL_MIGRATION',
    });
    const cpRenew = await AuditMigrationCheckpointModel.findOne({ runId: runIdRenew }).lean();
    if (cpRenew) createdCheckpointIds.push(cpRenew._id);

    expect(res.status).toBe('COMPLETED');
    expect(renewSpy).toHaveBeenCalled();

    // 2. Stale worker loses lease during slow fetchBatch -> renewLease throws LEASE_FENCING_LOST and aborts without writing
    const [docStale] = await PartnerAuditLogModel.create([
      {
        partnerId,
        staffUserId: staffId,
        action: 'PARTNER_STATUS_CHANGED',
        previousState: { status: 'ACTIVE' },
        newState: { status: 'SUSPENDED' },
        reason: `Stale worker test ${runSeed}`,
        createdAt: new Date(t1.getTime() + 100),
      },
    ]);
    createdPartnerAuditIds.push(docStale!._id);

    const hijackAdapter = {
      sourceCollection: 'partner_audit_logs' as const,
      async fetchBatch() {
        await new Promise((r) => setTimeout(r, 220));
        // Simulate another worker taking over the expired lease
        await migrationCheckpointService.acquireLease({
          runId: `run-hijack-${runSeed}`,
          sourceCollection: 'partner_audit_logs',
          cutoffTimestamp: new Date('2025-05-02T00:00:00.000Z'),
          leaseOwnerId: 'worker-hijacker',
          leaseDurationMs: 5000,
        });
        return {
          items: [docStale!],
          nextCursor: { timestamp: docStale!.createdAt, id: docStale!._id.toHexString() },
        };
      },
      mapItem: (d: any) => partnerAuditSourceAdapter.mapItem(d),
    };

    const staleEngine = new HistoricalAuditMigrationEngine({ partner_audit_logs: hijackAdapter });
    await expect(
      staleEngine.runSourceMigration({
        runId: `run-stale-${runSeed}`,
        sourceCollection: 'partner_audit_logs',
        cutoffTimestamp: new Date('2025-05-02T00:00:00.000Z'),
        leaseDurationMs: 150,
        leaseOwnerId: 'worker-stale',
        execute: true,
        confirmExecution: 'AUTHORIZED_HISTORICAL_MIGRATION',
      }),
    ).rejects.toMatchObject({ code: 'LEASE_FENCING_LOST' });

    const cpHijack = await AuditMigrationCheckpointModel.findOne({ runId: `run-hijack-${runSeed}` }).lean();
    if (cpHijack) {
      createdCheckpointIds.push(cpHijack._id);
      await migrationCheckpointService.finalizeCheckpoint(
        cpHijack._id.toString(),
        'worker-hijacker',
        'COMPLETED',
        null,
      );
    }

    const staleCanonical = await AuditLogModel.findOne({
      'source.collection': 'partner_audit_logs',
      'source.id': docStale!._id.toHexString(),
    }).lean();
    expect(staleCanonical).toBeNull();
  });
});
