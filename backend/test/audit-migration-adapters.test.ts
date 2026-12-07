import { describe, it, expect } from 'vitest';
import { Types } from 'mongoose';
import {
  partnerAuditSourceAdapter,
  customerAuditSourceAdapter,
  orderAuditSourceAdapter,
  priceHistorySourceAdapter,
  partnerAvailabilitySourceAdapter,
  partnerApplicationSourceAdapter,
  verifyCanonicalEquivalence,
  HistoricalAuditMigrationEngine,
  MigrationSafetyError,
} from '../src/services/audit/migration/index.js';
import { AuditMigrationQuarantineModel } from '../src/models/audit-migration-quarantine.model.js';

describe('AUD-4C Stage B: Historical Audit Migration Adapters & Safety Guards', () => {
  const staffId = new Types.ObjectId();
  const partnerId = new Types.ObjectId();
  const customerId = new Types.ObjectId();
  const orderId = new Types.ObjectId();
  const unitId = new Types.ObjectId();
  const pricingId = new Types.ObjectId();
  const jobId = new Types.ObjectId();
  const exactTs = new Date('2026-06-15T10:20:30.456Z');

  it('1. PartnerAuditSourceAdapter maps PARTNER_* and STORAGE_CLEANUP_JOB_RETRY_TRIGGERED with redaction', () => {
    const srcId = new Types.ObjectId();
    const [outcome] = partnerAuditSourceAdapter.mapItem({
      _id: srcId,
      partnerId,
      staffUserId: staffId,
      action: 'PARTNER_STATUS_CHANGED',
      previousState: { status: 'PENDING_VERIFICATION' },
      newState: { status: 'ACTIVE' },
      reason: 'Partner approved by staff',
      metadata: {
        staffEmail: 'ops@thehomez.in',
        staffPhone: '+919876543210',
        correlationId: 'corr-1',
      },
      createdAt: exactTs,
    } as any);

    expect(outcome!.status).toBe('MAPPED');
    if (outcome!.status === 'MAPPED') {
      expect(outcome.event.action).toBe('PARTNER_STATUS_CHANGED');
      expect(outcome.event.timestamp.getTime()).toBe(exactTs.getTime());
      expect(outcome.event.actor).toEqual({ id: staffId.toHexString(), type: 'STAFF', email: 'ops@thehomez.in' });
      expect(outcome.event.target).toEqual({ entityType: 'PARTNER', entityId: partnerId.toHexString() });
      expect(outcome.event.changes).toEqual([{ field: 'status', oldValue: 'PENDING_VERIFICATION', newValue: 'ACTIVE' }]);
      expect(outcome.event.source).toEqual({ collection: 'partner_audit_logs', id: srcId.toHexString() });
      expect(JSON.stringify(outcome.event.metadata)).not.toContain('+919876543210');
    }

    // STORAGE_CLEANUP_JOB_RETRY_TRIGGERED uses newState.jobId as SYSTEM_STORAGE target
    const retrySrcId = new Types.ObjectId();
    const [retryOutcome] = partnerAuditSourceAdapter.mapItem({
      _id: retrySrcId,
      partnerId,
      staffUserId: staffId,
      action: 'STORAGE_CLEANUP_JOB_RETRY_TRIGGERED',
      previousState: { status: 'FAILED', attempts: 3 },
      newState: { jobId: jobId.toHexString(), status: 'PENDING', attempts: 0 },
      reason: 'Manual retry triggered',
      createdAt: exactTs,
    } as any);
    expect(retryOutcome!.status).toBe('MAPPED');
    if (retryOutcome!.status === 'MAPPED') {
      expect(retryOutcome.event.target).toEqual({
        entityType: 'SYSTEM_STORAGE',
        entityId: jobId.toHexString(),
        parentEntityType: 'PARTNER',
        parentEntityId: partnerId.toHexString(),
      });
    }

    // Missing jobId quarantines as MISSING_TARGET_ENTITY (does not substitute partnerId)
    const [missingJobOutcome] = partnerAuditSourceAdapter.mapItem({
      _id: new Types.ObjectId(),
      partnerId,
      staffUserId: staffId,
      action: 'STORAGE_CLEANUP_JOB_RETRY_TRIGGERED',
      previousState: { status: 'FAILED', attempts: 1 },
      newState: { status: 'PENDING', attempts: 0 },
      reason: 'Manual retry triggered',
      createdAt: exactTs,
    } as any);
    expect(missingJobOutcome!.status).toBe('QUARANTINE');
    if (missingJobOutcome!.status === 'QUARANTINE') {
      expect(missingJobOutcome.reasonCode).toBe('MISSING_TARGET_ENTITY');
    }

    // STORAGE_TAG_HEALED has no verified legacy writer -> UNSUPPORTED_LEGACY_ACTION
    const [tagHealedOutcome] = partnerAuditSourceAdapter.mapItem({
      _id: new Types.ObjectId(),
      staffUserId: staffId,
      action: 'STORAGE_TAG_HEALED',
      previousState: {},
      newState: {},
      reason: 'Tag healed',
      createdAt: exactTs,
    } as any);
    expect(tagHealedOutcome!.status).toBe('QUARANTINE');
    if (tagHealedOutcome!.status === 'QUARANTINE') {
      expect(tagHealedOutcome.reasonCode).toBe('UNSUPPORTED_LEGACY_ACTION');
    }
  });

  it('2. PartnerAuditSourceAdapter quarantines sensitive/unsupported Mixed states and invalid timestamps', () => {
    const [sensitiveOutcome] = partnerAuditSourceAdapter.mapItem({
      _id: new Types.ObjectId(),
      partnerId,
      staffUserId: staffId,
      action: 'PARTNER_PROFILE_UPDATED',
      previousState: { nestedBlob: { rawBankAccount: '12345' } },
      newState: { nestedBlob: { rawBankAccount: '67890' } },
      reason: 'Profile updated',
      createdAt: exactTs,
    } as any);
    expect(sensitiveOutcome!.status).toBe('QUARANTINE');
    if (sensitiveOutcome!.status === 'QUARANTINE') {
      expect(sensitiveOutcome.reasonCode).toBe('UNSUPPORTED_OR_SENSITIVE_STATE');
    }

    const [badTsOutcome] = partnerAuditSourceAdapter.mapItem({
      _id: new Types.ObjectId(),
      partnerId,
      staffUserId: staffId,
      action: 'PARTNER_STATUS_CHANGED',
      previousState: { status: 'ACTIVE' },
      newState: { status: 'SUSPENDED' },
      reason: 'Suspended',
      createdAt: new Date('invalid'),
    } as any);
    expect(badTsOutcome!.status).toBe('QUARANTINE');
    if (badTsOutcome!.status === 'QUARANTINE') {
      expect(badTsOutcome.reasonCode).toBe('INVALID_TIMESTAMP');
    }
  });

  it('3. CustomerAuditSourceAdapter maps customer events cleanly', () => {
    const srcId = new Types.ObjectId();
    const [outcome] = customerAuditSourceAdapter.mapItem({
      _id: srcId,
      staffUserId: staffId,
      targetCustomerId: customerId,
      action: 'CUSTOMER_B2B_VERIFIED',
      previousState: { b2bVerified: false },
      newState: { b2bVerified: true, gstin: '29ABCDE1234F1Z5' },
      reason: 'B2B GST verified',
      createdAt: exactTs,
    } as any);
    expect(outcome!.status).toBe('MAPPED');
    if (outcome!.status === 'MAPPED') {
      expect(outcome.event.target).toEqual({ entityType: 'CUSTOMER', entityId: customerId.toHexString() });
      expect(outcome.event.source).toEqual({ collection: 'customer_audit_logs', id: srcId.toHexString() });
    }
  });

  it('4. OrderAuditSourceAdapter maps ORDER vs FULFILMENT_UNIT targets and quarantines unknown actorRole', () => {
    const [reassignOutcome] = orderAuditSourceAdapter.mapItem({
      _id: new Types.ObjectId(),
      orderId,
      fulfilmentUnitId: unitId,
      action: 'PARTNER_REASSIGNED',
      actorId: staffId,
      actorEmail: 'ops@thehomez.in',
      actorRole: 'OPS_MANAGER',
      reason: 'Partner capacity exceeded',
      previousState: { partnerId: partnerId.toHexString() },
      newState: { partnerId: new Types.ObjectId().toHexString() },
      createdAt: exactTs,
    } as any);
    expect(reassignOutcome!.status).toBe('MAPPED');
    if (reassignOutcome!.status === 'MAPPED') {
      expect(reassignOutcome.event.actor.type).toBe('STAFF');
      expect(reassignOutcome.event.actor.role).toBe('OPS_MANAGER');
      expect(reassignOutcome.event.target).toEqual({ entityType: 'ORDER', entityId: orderId.toHexString() });
    }

    const [unitOutcome] = orderAuditSourceAdapter.mapItem({
      _id: new Types.ObjectId(),
      orderId,
      fulfilmentUnitId: unitId,
      action: 'FULFILMENT_STATUS_UPDATED',
      actorId: staffId,
      actorEmail: 'partner@thehomez.in',
      actorRole: 'PARTNER_OPERATOR',
      reason: 'Dispatched from yard',
      previousState: { fulfilmentStatus: 'PACKED' },
      newState: { fulfilmentStatus: 'DISPATCHED' },
      createdAt: exactTs,
    } as any);
    expect(unitOutcome!.status).toBe('MAPPED');
    if (unitOutcome!.status === 'MAPPED') {
      expect(unitOutcome.event.actor.type).toBe('PARTNER');
      expect(unitOutcome.event.target).toEqual({
        entityType: 'FULFILMENT_UNIT',
        entityId: unitId.toHexString(),
        parentEntityType: 'ORDER',
        parentEntityId: orderId.toHexString(),
      });
    }

    // Unknown/custom actorRole must be quarantined (no `else STAFF`)
    const [unknownRoleOutcome] = orderAuditSourceAdapter.mapItem({
      _id: new Types.ObjectId(),
      orderId,
      action: 'ORDER_CANCELLED',
      actorId: staffId,
      actorEmail: 'custom@thehomez.in',
      actorRole: 'CUSTOM_UNVERIFIED_ROLE',
      reason: 'Cancelled',
      previousState: { orderStatus: 'PLACED' },
      newState: { orderStatus: 'CANCELLED' },
      createdAt: exactTs,
    } as any);
    expect(unknownRoleOutcome!.status).toBe('QUARANTINE');
    if (unknownRoleOutcome!.status === 'QUARANTINE') {
      expect(unknownRoleOutcome.reasonCode).toBe('ACTOR_IDENTITY_UNRESOLVED');
    }
  });

  it('5. PriceHistorySourceAdapter maps pricing actions and structured tiers', () => {
    const srcId = new Types.ObjectId();
    const [outcome] = priceHistorySourceAdapter.mapItem({
      _id: srcId,
      pricingId,
      action: 'UPDATED',
      previousB2cPricePaise: 10000,
      newB2cPricePaise: 12000,
      previousB2cMrpPaise: null,
      newB2cMrpPaise: null,
      previousB2bPricePaise: null,
      newB2bPricePaise: null,
      previousTiers: [{ minQuantity: '10', pricePaise: 9500 }],
      newTiers: [{ minQuantity: '10', pricePaise: 11000 }],
      changeReason: 'Supplier cost revision',
      changedBy: staffId,
      createdAt: exactTs,
    } as any);
    expect(outcome!.status).toBe('MAPPED');
    if (outcome!.status === 'MAPPED') {
      expect(outcome.event.action).toBe('PRICING_UPDATED');
      expect(outcome.event.target).toEqual({ entityType: 'PRICING', entityId: pricingId.toHexString() });
      expect(outcome.event.changes).toHaveLength(2);
    }
  });

  it('6. PartnerAvailabilitySourceAdapter quarantines unresolved actor identity without UserModel lookup', () => {
    const [outcome] = partnerAvailabilitySourceAdapter.mapItem({
      _id: new Types.ObjectId(),
      partnerProductId: new Types.ObjectId(),
      partnerId,
      changedBy: staffId,
      previousState: true,
      newState: false,
      createdAt: exactTs,
    } as any);
    expect(outcome!.status).toBe('QUARANTINE');
    if (outcome!.status === 'QUARANTINE') {
      expect(outcome.reasonCode).toBe('ACTOR_IDENTITY_UNRESOLVED');
    }
  });

  it('7. PartnerApplicationSourceAdapter handles embedded subdocs, missing IDs, unsupported actions, and ambiguous transitions', () => {
    const appId = new Types.ObjectId();
    const sub1 = new Types.ObjectId();
    const sub2 = new Types.ObjectId();
    const sub3 = new Types.ObjectId();
    const sub4 = new Types.ObjectId();
    const cutoff = new Date('2026-07-01T00:00:00.000Z');

    const outcomes = partnerApplicationSourceAdapter.mapItem(
      {
        _id: appId,
        businessName: 'Apex Traders',
        auditHistory: [
          {
            _id: sub1,
            action: 'APPLICATION_SUBMITTED',
            performedBy: staffId,
            timestamp: exactTs,
            newStatus: 'SUBMITTED',
            reason: 'Initial submission',
          },
          {
            _id: sub2,
            action: 'APPLICATION_UNDER_REVIEW',
            performedBy: staffId,
            timestamp: new Date(exactTs.getTime() + 1000),
            previousStatus: 'SUBMITTED',
            newStatus: 'UNDER_REVIEW',
            reason: 'Review started',
          },
          {
            // Missing _id
            action: 'APPLICATION_REJECTED',
            performedBy: staffId,
            timestamp: new Date(exactTs.getTime() + 2000),
            previousStatus: 'UNDER_REVIEW',
            newStatus: 'REJECTED',
          },
          {
            _id: sub3,
            action: 'APPLICATION_ASSIGNED', // Unsupported
            performedBy: staffId,
            timestamp: new Date(exactTs.getTime() + 3000),
          },
          {
            _id: sub4,
            action: 'APPLICATION_WITHDRAWN', // Ambiguous (no previousStatus and chain broken)
            performedBy: staffId,
            timestamp: new Date(exactTs.getTime() + 4000),
            newStatus: 'WITHDRAWN',
          },
          {
            _id: new Types.ObjectId(),
            action: 'APPLICATION_APPROVED',
            performedBy: staffId,
            timestamp: new Date('2026-08-01T00:00:00.000Z'), // After cutoff -> skipped
            previousStatus: 'SUBMITTED',
            newStatus: 'APPROVED',
          },
        ],
      } as any,
      cutoff,
    );

    expect(outcomes).toHaveLength(5);
    expect(outcomes[0]!.status).toBe('MAPPED');
    expect(outcomes[1]!.status).toBe('MAPPED');
    if (outcomes[1]!.status === 'MAPPED') {
      expect(outcomes[1].event.action).toBe('APPLICATION_STATUS_CHANGED');
    }
    expect(outcomes[2]!.status).toBe('QUARANTINE');
    if (outcomes[2]!.status === 'QUARANTINE') {
      expect(outcomes[2].reasonCode).toBe('MISSING_EMBEDDED_SUBDOCUMENT_ID');
    }
    expect(outcomes[3]!.status).toBe('QUARANTINE');
    if (outcomes[3]!.status === 'QUARANTINE') {
      expect(outcomes[3].reasonCode).toBe('UNSUPPORTED_LEGACY_ACTION');
    }
    expect(outcomes[4]!.status).toBe('QUARANTINE');
    if (outcomes[4]!.status === 'QUARANTINE') {
      expect(outcomes[4].reasonCode).toBe('HISTORICAL_STATUS_TRANSITION_AMBIGUOUS');
    }
  });

  it('8. provenance comparison reports complete, partial, different, and uncomparable outcomes', () => {
    const srcId = new Types.ObjectId();
    const expected = {
      action: 'PARTNER_STATUS_CHANGED' as const,
      actor: { id: staffId.toHexString(), type: 'STAFF' as const, email: 'ops@thehomez.in' },
      target: { entityType: 'PARTNER' as const, entityId: partnerId.toHexString() },
      changes: [{ field: 'status', oldValue: 'PENDING_VERIFICATION', newValue: 'ACTIVE' }],
      metadata: { staffEmail: 'ops@thehomez.in' },
      timestamp: exactTs,
      reason: 'approved transition',
      source: { collection: 'partner_audit_logs' as const, id: srcId.toHexString() },
    };

    const exactMatch = verifyCanonicalEquivalence(
      {
        action: 'PARTNER_STATUS_CHANGED',
        actor: { id: staffId.toHexString(), type: 'STAFF', email: 'ops@thehomez.in' },
        target: { entityType: 'PARTNER', entityId: partnerId.toHexString() },
        changes: [{ field: 'status', oldValue: 'PENDING_VERIFICATION', newValue: 'ACTIVE' }],
        metadata: { staffEmail: 'ops@thehomez.in' },
        timestamp: new Date(exactTs.getTime()),
        reason: 'approved transition',
        source: { collection: 'partner_audit_logs', id: srcId.toHexString() },
      } as any,
      expected,
    );
    expect(exactMatch.outcome).toBe('UNKNOWN'); // absent historical role/context remains unknown
    expect(exactMatch.diagnostic).toBe('PARTIAL_EQUIVALENCE');
    expect(exactMatch.diffFields).toEqual([]);
    expect(exactMatch.unknownFields).toContain('actor.role');

    // 1ms difference must NOT be tolerated
    const oneMsDiff = verifyCanonicalEquivalence(
      {
        ...expected,
        timestamp: new Date(exactTs.getTime() + 1),
      } as any,
      expected,
    );
    expect(oneMsDiff.outcome).toBe('DIFFERENT');
    expect(oneMsDiff.diffFields).toContain('timestamp');
  });

  it('compares only source-supported values and validates provenance without comparing labels', () => {
    const srcId = new Types.ObjectId();
    const expected = {
      action: 'ORDER_STATUS_UPDATED' as const,
      actor: { id: staffId.toHexString(), type: 'STAFF' as const, role: 'OPS_MANAGER' },
      target: { entityType: 'ORDER' as const, entityId: partnerId.toHexString(), label: 'new display label' },
      changes: [{ field: 'status', oldValue: 'OPEN', newValue: 'CLOSED' }],
      metadata: { ipAddress: 'redacted', userAgent: 'redacted' },
      reason: 'same reason', timestamp: exactTs,
      source: { collection: 'order_audit_logs' as const, id: srcId.toHexString() },
    };
    const canonical = {
      action: expected.action, actor: { ...expected.actor, email: 'canonical-only@example.invalid' },
      target: { ...expected.target, label: 'old display label' }, changes: [...expected.changes,
        { field: 'paymentStatus', oldValue: 'PENDING', newValue: 'PAID' }],
      metadata: expected.metadata, reason: expected.reason, timestamp: exactTs,
      source: expected.source,
    } as any;
    const partial = verifyCanonicalEquivalence(canonical, expected);
    expect(partial.outcome).toBe('UNKNOWN');
    expect(partial.diagnostic).toBe('PARTIAL_EQUIVALENCE');
    expect(partial.diffFields).toEqual([]);
    expect(partial.unknownFields).toContain('changes.additionalCanonicalFields');

    const mismatch = verifyCanonicalEquivalence({ ...canonical, actor: { ...canonical.actor, role: 'SUPPORT' } }, expected);
    expect(mismatch.outcome).toBe('DIFFERENT');
    expect(mismatch.diffFields).toContain('actor.role');
    const wrongSource = verifyCanonicalEquivalence({ ...canonical, source: { ...expected.source, id: partnerId.toHexString() } }, expected);
    expect(wrongSource.diffFields).toContain('source');

    const completeExpected = {
      ...expected,
      actor: { ...expected.actor, email: 'ops@example.invalid' },
    };
    const complete = verifyCanonicalEquivalence({
      ...completeExpected,
      target: { ...completeExpected.target, label: 'different but display-only' },
    } as any, completeExpected);
    expect(complete.outcome).toBe('EQUAL');
    expect(complete.diagnostic).toBe('COMPLETE_EQUIVALENCE');
  });

  it('treats absent actor email as unknown, compares populated email and reason, and preserves explicit null distinctions', () => {
    const srcId = new Types.ObjectId();
    const expected = {
      action: 'PARTNER_STATUS_CHANGED' as const,
      actor: { id: staffId.toHexString(), type: 'STAFF' as const },
      target: { entityType: 'PARTNER' as const, entityId: partnerId.toHexString() },
      changes: [{ field: 'status', oldValue: null, newValue: 'ACTIVE' }],
      metadata: {}, timestamp: exactTs, reason: 'source reason',
      source: { collection: 'partner_audit_logs' as const, id: srcId.toHexString() },
    };
    const base = { ...expected, actor: { ...expected.actor, email: 'staff@example.invalid' }, source: expected.source } as any;
    const absentEmail = verifyCanonicalEquivalence(base, expected);
    expect(absentEmail.outcome).toBe('UNKNOWN');
    expect(absentEmail.diffFields).not.toContain('actor.email');
    const metadataAbsentVsNull = verifyCanonicalEquivalence(
      { ...base, metadata: { staffEmail: null, ipAddress: null } },
      { ...expected, metadata: { staffEmail: null } },
    );
    expect(metadataAbsentVsNull.outcome).toBe('UNKNOWN');
    expect(metadataAbsentVsNull.diffFields).not.toContain('metadata.staffEmail');
    expect(metadataAbsentVsNull.unknownFields).toContain('metadata.ipAddress');
    const noSourceIdentity = verifyCanonicalEquivalence({ ...base, source: undefined }, { ...expected, source: undefined } as any);
    expect(noSourceIdentity.outcome).toBe('UNKNOWN');
    expect(noSourceIdentity.diagnostic).toBe('UNCOMPARABLE_EVENT');
    const differentReason = verifyCanonicalEquivalence({ ...base, reason: 'different source reason' }, expected);
    expect(differentReason.diffFields).toContain('reason');
    const nullMismatch = verifyCanonicalEquivalence({ ...base, changes: [{ field: 'status', oldValue: 'PENDING', newValue: 'ACTIVE' }] }, expected);
    expect(nullMismatch.diffFields).toContain('changes.status');
  });

  it('9. HistoricalAuditMigrationEngine blocks unauthorized or production execution by default', async () => {
    const engine = new HistoricalAuditMigrationEngine();
    await expect(
      engine.runSourceMigration({
        runId: 'run-1',
        sourceCollection: 'partner_audit_logs',
        cutoffTimestamp: new Date(),
        execute: false,
      }),
    ).rejects.toThrow(MigrationSafetyError);
  });

  it('10. HistoricalAuditMigrationEngine fails closed for production, staging, unset, development, remote DB, and unexpected DB name', async () => {
    const engine = new HistoricalAuditMigrationEngine();
    const origNodeEnv = process.env.NODE_ENV;
    const origTestUri = process.env.MONGODB_TEST_URI;
    const origUri = process.env.MONGODB_URI;

    try {
      const baseOpts = {
        runId: 'run-safety-check',
        sourceCollection: 'partner_audit_logs' as const,
        cutoffTimestamp: new Date(),
        execute: true,
        confirmExecution: 'AUTHORIZED_HISTORICAL_MIGRATION' as const,
      };

      for (const envVal of ['production', 'staging', 'development', undefined]) {
        if (envVal === undefined) {
          delete process.env.NODE_ENV;
        } else {
          process.env.NODE_ENV = envVal;
        }
        await expect(engine.runSourceMigration(baseOpts)).rejects.toThrow(MigrationSafetyError);
      }

      process.env.NODE_ENV = 'test';
      process.env.MONGODB_TEST_URI = 'mongodb://remote-db.example.com:27017/thehomez_test';
      await expect(engine.runSourceMigration(baseOpts)).rejects.toMatchObject({
        code: 'ISOLATED_TEST_DB_REQUIRED',
      });

      process.env.MONGODB_TEST_URI = 'mongodb://127.0.0.1:27017/thehomez';
      await expect(engine.runSourceMigration(baseOpts)).rejects.toMatchObject({
        code: 'ISOLATED_TEST_DB_REQUIRED',
      });
    } finally {
      if (origNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = origNodeEnv;
      if (origTestUri === undefined) delete process.env.MONGODB_TEST_URI;
      else process.env.MONGODB_TEST_URI = origTestUri;
      if (origUri === undefined) delete process.env.MONGODB_URI;
      else process.env.MONGODB_URI = origUri;
    }
  });

  it('11. PriceHistorySourceAdapter quarantines invalid tiers and omits undefined MRP/B2B null->null changes', () => {
    const [invalidTierOutcome] = priceHistorySourceAdapter.mapItem({
      _id: new Types.ObjectId(),
      pricingId,
      action: 'UPDATED',
      previousB2cPricePaise: 10000,
      newB2cPricePaise: 11000,
      previousTiers: [{ minQuantity: '', pricePaise: -5 }],
      newTiers: [],
      changeReason: 'Invalid tier test',
      changedBy: staffId,
      createdAt: exactTs,
    } as any);
    expect(invalidTierOutcome!.status).toBe('QUARANTINE');
    if (invalidTierOutcome!.status === 'QUARANTINE') {
      expect(invalidTierOutcome.reasonCode).toBe('UNSUPPORTED_OR_SENSITIVE_STATE');
    }

    const [cleanOutcome] = priceHistorySourceAdapter.mapItem({
      _id: new Types.ObjectId(),
      pricingId,
      action: 'CREATED',
      previousB2cPricePaise: null,
      newB2cPricePaise: 10000,
      previousTiers: [],
      newTiers: [],
      changeReason: 'Initial price',
      changedBy: staffId,
      createdAt: exactTs,
    } as any);
    expect(cleanOutcome!.status).toBe('MAPPED');
    if (cleanOutcome!.status === 'MAPPED') {
      expect(cleanOutcome.event.changes).toEqual([
        { field: 'b2cPricePaise', oldValue: null, newValue: 10000 },
      ]);
    }
  });

  it('12. AuditMigrationQuarantineModel schema rejects nested objects, oversized strings, and sensitive keys in diagnostics', async () => {
    const base = {
      sourceCollection: 'partner_audit_logs',
      sourceId: new Types.ObjectId().toHexString(),
      reasonCode: 'UNSUPPORTED_OR_SENSITIVE_STATE',
      failureCategory: 'STATE_PROJECTION_FAILED',
      runId: 'run-schema-val',
    };

    const nestedDoc = new AuditMigrationQuarantineModel({
      ...base,
      diagnostics: { nested: { secret: '123' } },
    });
    await expect(nestedDoc.validate()).rejects.toThrow();

    const sensitiveKeyDoc = new AuditMigrationQuarantineModel({
      ...base,
      diagnostics: { staffPhone: '+919876543210' },
    });
    await expect(sensitiveKeyDoc.validate()).rejects.toThrow();

    const oversizedDoc = new AuditMigrationQuarantineModel({
      ...base,
      diagnostics: { reason: 'x'.repeat(501) },
    });
    await expect(oversizedDoc.validate()).rejects.toThrow();
  });
});
