import { describe, it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import {
  AuditLogModel,
  APPROVED_AUDIT_ACTIONS,
  APPROVED_ENTITY_TYPES,
  APPROVED_ACTOR_TYPES,
  APPROVED_PROVENANCE_COLLECTIONS,
} from '../src/models/audit-log.model.js';
import type {
  AuditAction,
  AuditEntityType,
  AuditActorType,
  AuditProvenanceSourceCollection,
} from '@thehomez/shared-types';

describe('Stage AUD-1: Core Contracts & Canonical AuditLogModel', () => {
  const dummyHexId = new Types.ObjectId().toHexString();
  const dummyParentHexId = new Types.ObjectId().toHexString();

  const createValidAuditDoc = (overrides = {}) => {
    return new AuditLogModel({
      timestamp: new Date('2026-11-20T10:00:00.000Z'),
      action: 'PARTNER_STATUS_CHANGED',
      actor: {
        id: dummyHexId,
        type: 'STAFF',
        role: 'OPS_MANAGER',
        email: 'ops@thehomez.in',
        name: 'Operations Manager',
      },
      target: {
        entityType: 'PARTNER',
        entityId: dummyHexId,
        label: 'Shree Cement Yard',
      },
      reason: 'Standard quarterly operational compliance review',
      changes: [
        {
          field: 'status',
          oldValue: 'PENDING_VERIFICATION',
          newValue: 'ACTIVE',
        },
      ],
      metadata: {
        ipAddress: '192.168.1.1',
        userAgent: 'Mozilla/5.0 AdminConsole',
        correlationId: 'req-corr-12345',
        channel: 'ADMIN',
      },
      ...overrides,
    });
  };

  describe('1. Schema Validation & Approved Action/Entity Enums', () => {
    it('accepts a fully-formed valid audit document', () => {
      const doc = createValidAuditDoc();
      const err = doc.validateSync();
      expect(err).toBeUndefined();
      expect(doc.action).toBe('PARTNER_STATUS_CHANGED');
      expect(doc.timestamp.toISOString()).toBe('2026-11-20T10:00:00.000Z');
      expect(doc.actor.id).toBe(dummyHexId);
    });

    it('accepts each of the approved audit action codes', () => {
      for (const action of APPROVED_AUDIT_ACTIONS) {
        const doc = createValidAuditDoc({ action });
        const err = doc.validateSync();
        expect(err, `Action "${action}" should be valid`).toBeUndefined();
      }
    });

    it('rejects unapproved or speculative audit actions', () => {
      const speculativeActions = [
        'CATEGORY_TREE_RESTRUCTURED',
        'PRODUCT_VARIANT_INVENTORY_ADJUSTED',
        'RBAC_DYNAMIC_ROLE_CREATED',
        'FINANCE_SETTLEMENT_BATCH_CLOSED',
        'UNKNOWN_RANDOM_ACTION',
      ];

      for (const badAction of speculativeActions) {
        const doc = createValidAuditDoc({ action: badAction as unknown as AuditAction });
        const err = doc.validateSync();
        expect(err, `Action "${badAction}" should fail validation`).toBeDefined();
        expect(err?.errors['action']).toBeDefined();
      }
    });

    it('accepts each of the approved entity types', () => {
      for (const entityType of APPROVED_ENTITY_TYPES) {
        const doc = createValidAuditDoc({
          target: {
            entityType,
            entityId: dummyHexId,
          },
        });
        const err = doc.validateSync();
        expect(err, `EntityType "${entityType}" should be valid`).toBeUndefined();
      }
    });

    it('rejects unapproved entity types', () => {
      const invalidTypes = ['PRODUCT_VARIANT', 'INVENTORY_BATCH', 'PAYOUT_RECORD', 'CATEGORY_NODE'];
      for (const badType of invalidTypes) {
        const doc = createValidAuditDoc({
          target: {
            entityType: badType as unknown as AuditEntityType,
            entityId: dummyHexId,
          },
        });
        const err = doc.validateSync();
        expect(err?.errors['target.entityType']).toBeDefined();
      }
    });
  });

  describe('2. Actor & Entity ID Validation Rules', () => {
    it('accepts valid 24-hex ObjectId strings for actor.id on STAFF, PARTNER, and CUSTOMER', () => {
      for (const type of ['STAFF', 'PARTNER', 'CUSTOMER'] as const) {
        const doc = createValidAuditDoc({
          actor: {
            id: dummyHexId,
            type,
          },
        });
        const err = doc.validateSync();
        expect(err).toBeUndefined();
      }
    });

    it('rejects invalid non-24-hex string for human actor ID', () => {
      const invalidIds = ['invalid-id', '12345', 'not-a-valid-hex-objectid-123456789'];
      for (const badId of invalidIds) {
        const doc = createValidAuditDoc({
          actor: {
            id: badId,
            type: 'STAFF',
          },
        });
        const err = doc.validateSync();
        expect(err?.errors['actor.id']).toBeDefined();
      }
    });

    it('accepts valid 24-hex ObjectId strings for target.entityId and target.parentEntityId', () => {
      const doc = createValidAuditDoc({
        target: {
          entityType: 'FULFILMENT_UNIT',
          entityId: dummyHexId,
          parentEntityType: 'ORDER',
          parentEntityId: dummyParentHexId,
          label: 'Fulfilment Unit 1',
        },
      });
      const err = doc.validateSync();
      expect(err).toBeUndefined();
    });

    it('rejects malformed non-hex string for target.entityId and target.parentEntityId', () => {
      const doc = createValidAuditDoc({
        target: {
          entityType: 'ORDER',
          entityId: 'bad-entity-id',
          parentEntityId: 'bad-parent-id',
        },
      });
      const err = doc.validateSync();
      expect(err?.errors['target.entityId']).toBeDefined();
      expect(err?.errors['target.parentEntityId']).toBeDefined();
    });

    it('allows target.entityId to be null for global system mutations (e.g. SYSTEM_STORAGE)', () => {
      const doc = createValidAuditDoc({
        action: 'STORAGE_TAG_HEALED',
        target: {
          entityType: 'SYSTEM_STORAGE',
          entityId: null,
          label: 'Orphaned storage tag reconciliation',
        },
      });
      const err = doc.validateSync();
      expect(err).toBeUndefined();
    });
  });

  describe('3. System & Unresolved Historical Actors', () => {
    it('accepts a system actor with slug ID and null email/name without fabricating user records', () => {
      const doc = createValidAuditDoc({
        action: 'STORAGE_CLEANUP_JOB_RETRY_TRIGGERED',
        actor: {
          id: 'storage-cleanup-cron-01',
          type: 'SYSTEM',
          role: 'SYSTEM',
          email: null,
          name: null,
        },
        target: {
          entityType: 'SYSTEM_STORAGE',
          entityId: null,
        },
      });
      const err = doc.validateSync();
      expect(err).toBeUndefined();
      expect(doc.actor.id).toBe('storage-cleanup-cron-01');
      expect(doc.actor.email).toBeNull();
      expect(doc.actor.name).toBeNull();
    });

    it('accepts an unresolved historical staff actor with 24-hex ID, UNKNOWN role, and null email', () => {
      const doc = createValidAuditDoc({
        actor: {
          id: dummyHexId,
          type: 'STAFF',
          role: 'UNKNOWN',
          email: null,
          name: null,
        },
      });
      const err = doc.validateSync();
      expect(err).toBeUndefined();
      expect(doc.actor.id).toBe(dummyHexId);
      expect(doc.actor.role).toBe('UNKNOWN');
      expect(doc.actor.email).toBeNull();
    });

    it('accepts an actor with null id when historical actor record was missing/omitted', () => {
      const doc = createValidAuditDoc({
        actor: {
          id: null,
          type: 'SYSTEM',
          role: 'UNKNOWN',
          email: null,
          name: null,
        },
      });
      const err = doc.validateSync();
      expect(err).toBeUndefined();
      expect(doc.actor.id).toBeNull();
    });
  });

  describe('4. Bounded Scalar and Flat Structured Change Values', () => {
    it('accepts scalar changes (string, number, boolean, null)', () => {
      const doc = createValidAuditDoc({
        changes: [
          { field: 'isActive', oldValue: false, newValue: true },
          { field: 'pricePaise', oldValue: 50000, newValue: 45000 },
          { field: 'notes', oldValue: null, newValue: 'Updated notes' },
        ],
      });
      const err = doc.validateSync();
      expect(err).toBeUndefined();
      expect(doc.changes?.[0].field).toBe('isActive');
      expect(doc.changes?.[0].oldValue).toBe(false);
      expect(doc.changes?.[0].newValue).toBe(true);
    });

    it('accepts array of scalars (e.g. assigned service areas or flags)', () => {
      const doc = createValidAuditDoc({
        action: 'PARTNER_SERVICE_AREAS_ASSIGNED',
        changes: [
          {
            field: 'serviceAreaIds',
            oldValue: [dummyHexId],
            newValue: [dummyHexId, dummyParentHexId],
          },
        ],
      });
      const err = doc.validateSync();
      expect(err).toBeUndefined();
      expect(Array.isArray(doc.changes?.[0].newValue)).toBe(true);
    });

    it('accepts flat structured tiers (depth 1) for B2B volume pricing changes', () => {
      const doc = createValidAuditDoc({
        action: 'PRICING_UPDATED',
        target: {
          entityType: 'PRICING',
          entityId: dummyHexId,
        },
        changes: [
          {
            field: 'pricingTiers',
            oldValue: [{ minQuantity: 1, pricePaise: 50000 }],
            newValue: [
              { minQuantity: 1, pricePaise: 45000 },
              { minQuantity: '50', pricePaise: 40000 },
            ],
          },
        ],
      });
      const err = doc.validateSync();
      expect(err).toBeUndefined();
      const tiers = doc.changes?.[0].newValue as any[];
      expect(tiers).toHaveLength(2);
      expect(tiers[0].minQuantity).toBe(1);
      expect(tiers[0].pricePaise).toBe(45000);
      expect(tiers[1].minQuantity).toBe('50');
      expect(tiers[1].pricePaise).toBe(40000);
    });

    it('rejects arbitrary nested JSON objects (preventing unbounded Mixed bloat)', () => {
      const doc = createValidAuditDoc({
        changes: [
          {
            field: 'unboundedObject',
            oldValue: { nested: { deep: 'arbitrary object graph' } },
            newValue: null,
          },
        ],
      });
      const err = doc.validateSync();
      expect(err).toBeDefined();
      expect(err?.message).toMatch(/Cast to BoundedAuditChangeValue failed/);
    });

    it('rejects nested objects inside structured tier items (violating depth of 1)', () => {
      const doc = createValidAuditDoc({
        changes: [
          {
            field: 'invalidTier',
            oldValue: [],
            newValue: [
              {
                minQuantity: 1,
                pricePaise: 50000,
                nestedDisallowed: { foo: 'bar' }, // violates depth 1
              },
            ],
          },
        ],
      });
      const err = doc.validateSync();
      expect(err).toBeDefined();
      expect(err?.message).toMatch(/Cast to BoundedAuditChangeValue failed/);
      expect((err as any)?.errors?.['changes.0.newValue']?.reason?.message).toMatch(
        /violating maximum depth of 1/,
      );
    });

    it('rejects scalar strings exceeding 1024 characters', () => {
      const hugeString = 'x'.repeat(1025);
      const doc = createValidAuditDoc({
        changes: [
          {
            field: 'description',
            oldValue: 'original',
            newValue: hugeString,
          },
        ],
      });
      const err = doc.validateSync();
      expect(err).toBeDefined();
      expect(err?.message).toMatch(/Cast to BoundedAuditChangeValue failed/);
      expect((err as any)?.errors?.['changes.0.newValue']?.reason?.message).toMatch(
        /exceeds maximum limit of 1024 characters/,
      );
    });
  });

  describe('5. Payload Size and Array Boundary Limits', () => {
    it('rejects changes array exceeding 50 field modifications', () => {
      const fiftyOneChanges = Array.from({ length: 51 }, (_, i) => ({
        field: `field_${i}`,
        oldValue: 'a',
        newValue: 'b',
      }));

      const doc = createValidAuditDoc({
        changes: fiftyOneChanges,
      });
      const err = doc.validateSync();
      expect(err?.errors['changes']).toBeDefined();
      expect(err?.errors['changes'].message).toMatch(/cannot exceed 50 field modifications/);
    });

    it('rejects a change array value containing more than 50 elements', () => {
      const fiftyOneItems = Array.from({ length: 51 }, (_, i) => `item_${i}`);
      const doc = createValidAuditDoc({
        changes: [
          {
            field: 'items',
            oldValue: [],
            newValue: fiftyOneItems,
          },
        ],
      });
      const err = doc.validateSync();
      expect(err).toBeDefined();
      expect(err?.message).toMatch(/Cast to BoundedAuditChangeValue failed/);
      expect((err as any)?.errors?.['changes.0.newValue']?.reason?.message).toMatch(
        /exceeds maximum limit of 50 items/,
      );
    });

    it('rejects total serialized changes payload exceeding 32 KB', () => {
      // 35 field modifications with large ~1KB string values -> ~35 KB total
      const bigChanges = Array.from({ length: 35 }, (_, i) => ({
        field: `field_${i}`,
        oldValue: 'a'.repeat(500),
        newValue: 'b'.repeat(500),
      }));

      const doc = createValidAuditDoc({
        changes: bigChanges,
      });
      const err = doc.validateSync();
      expect(err?.errors['changes']).toBeDefined();
      expect(err?.errors['changes'].message).toMatch(/cannot exceed 32 KB/);
    });
  });

  describe('6. Migration Provenance Validation (Both-Present / Both-Absent)', () => {
    it('accepts runtime events where provenance is completely omitted', () => {
      const doc = createValidAuditDoc({ source: undefined });
      const err = doc.validateSync();
      expect(err).toBeUndefined();
      expect(doc.source).toBeUndefined();
    });

    it('accepts migration documents where BOTH source.collection and source.id are valid', () => {
      for (const collection of APPROVED_PROVENANCE_COLLECTIONS) {
        const doc = createValidAuditDoc({
          source: {
            collection,
            id: dummyHexId,
          },
        });
        const err = doc.validateSync();
        expect(err, `Source collection "${collection}" should be accepted`).toBeUndefined();
        expect(doc.source?.collection).toBe(collection);
        expect(doc.source?.id).toBe(dummyHexId);
      }
    });

    it('rejects provenance when source.collection is present but source.id is missing', () => {
      const doc = createValidAuditDoc({
        source: {
          collection: 'partner_audit_logs',
        } as any,
      });
      const err = doc.validateSync();
      expect(err).toBeDefined();
      expect(err?.errors['source.id'] || err?.errors['source']).toBeDefined();
    });

    it('rejects provenance when source.id is present but source.collection is missing', () => {
      const doc = createValidAuditDoc({
        source: {
          id: dummyHexId,
        } as any,
      });
      const err = doc.validateSync();
      expect(err).toBeDefined();
      expect(err?.errors['source.collection'] || err?.errors['source']).toBeDefined();
    });

    it('rejects unapproved provenance source collection names', () => {
      const doc = createValidAuditDoc({
        source: {
          collection: 'unapproved_collection_name' as AuditProvenanceSourceCollection,
          id: dummyHexId,
        },
      });
      const err = doc.validateSync();
      expect(err?.errors['source.collection']).toBeDefined();
    });

    it('rejects non-hex string for source.id', () => {
      const doc = createValidAuditDoc({
        source: {
          collection: 'partner_audit_logs',
          id: 'invalid-non-hex-id',
        },
      });
      const err = doc.validateSync();
      expect(err?.errors['source.id']).toBeDefined();
    });
  });

  describe('7. Partial Unique Provenance Index & Canonical Query Indexes', () => {
    const indexes = AuditLogModel.schema.indexes();

    it('defines partial unique index enforcing uniqueness strictly when BOTH provenance fields exist', () => {
      const provenanceIndex = indexes.find(([spec]) => spec['source.collection'] === 1 && spec['source.id'] === 1);
      expect(provenanceIndex).toBeDefined();
      const [spec, options] = provenanceIndex!;
      expect(spec).toEqual({ 'source.collection': 1, 'source.id': 1 });
      expect(options?.unique).toBe(true);
      expect(options?.partialFilterExpression).toEqual({
        'source.collection': { $type: 'string' },
        'source.id': { $type: 'string' },
      });
      expect(options?.name).toBe('uniq_audit_source_provenance');
    });

    it('defines query index for target lookup aligned on canonical timestamp: target.entityType + target.entityId + timestamp: -1', () => {
      const targetIndex = indexes.find(
        ([spec]) => spec['target.entityType'] === 1 && spec['target.entityId'] === 1 && spec.timestamp === -1,
      );
      expect(targetIndex).toBeDefined();
      expect(targetIndex?.[1]?.name).toBe('idx_audit_logs_target_time');
    });

    it('defines query index for action lookup aligned on timestamp: action + timestamp: -1', () => {
      const actionIndex = indexes.find(([spec]) => spec.action === 1 && spec.timestamp === -1);
      expect(actionIndex).toBeDefined();
      expect(actionIndex?.[1]?.name).toBe('idx_audit_logs_action_time');
    });

    it('defines query index for actor lookup aligned on timestamp: actor.id + timestamp: -1', () => {
      const actorIndex = indexes.find(([spec]) => spec['actor.id'] === 1 && spec.timestamp === -1);
      expect(actorIndex).toBeDefined();
      expect(actorIndex?.[1]?.name).toBe('idx_audit_logs_actor_time');
    });

    it('defines standalone chronological sort index: timestamp: -1', () => {
      const timeIndex = indexes.find(([spec]) => Object.keys(spec).length === 1 && spec.timestamp === -1);
      expect(timeIndex).toBeDefined();
      expect(timeIndex?.[1]?.name).toBe('idx_audit_logs_timestamp_desc');
    });
  });

  describe('8. Immutability Protections & Mutation Block Hooks', () => {
    it('blocks save() when document is not new (isNew === false)', async () => {
      const doc = createValidAuditDoc();
      doc.isNew = false;
      await expect(doc.save()).rejects.toThrow(/AUDIT_LOG_IMMUTABLE: Audit log records cannot be modified/);
    });

    it('blocks query-level updateOne with AUDIT_LOG_IMMUTABLE', async () => {
      await expect(
        AuditLogModel.updateOne({ _id: dummyHexId }, { $set: { reason: 'Tamper attempt' } }),
      ).rejects.toThrow(/AUDIT_LOG_IMMUTABLE/);
    });

    it('blocks query-level updateMany with AUDIT_LOG_IMMUTABLE', async () => {
      await expect(
        AuditLogModel.updateMany({}, { $set: { reason: 'Tamper attempt' } }),
      ).rejects.toThrow(/AUDIT_LOG_IMMUTABLE/);
    });

    it('blocks query-level findOneAndUpdate with AUDIT_LOG_IMMUTABLE', async () => {
      await expect(
        AuditLogModel.findOneAndUpdate({ _id: dummyHexId }, { $set: { reason: 'Tamper attempt' } }),
      ).rejects.toThrow(/AUDIT_LOG_IMMUTABLE/);
    });

    it('blocks query-level replaceOne with AUDIT_LOG_IMMUTABLE', async () => {
      await expect(
        AuditLogModel.replaceOne({ _id: dummyHexId }, { reason: 'Tamper attempt' } as any),
      ).rejects.toThrow(/AUDIT_LOG_IMMUTABLE/);
    });

    it('blocks query-level deleteOne with AUDIT_LOG_IMMUTABLE', async () => {
      await expect(AuditLogModel.deleteOne({ _id: dummyHexId })).rejects.toThrow(/AUDIT_LOG_IMMUTABLE/);
    });

    it('blocks query-level deleteMany with AUDIT_LOG_IMMUTABLE', async () => {
      await expect(AuditLogModel.deleteMany({})).rejects.toThrow(/AUDIT_LOG_IMMUTABLE/);
    });

    it('blocks query-level findOneAndDelete with AUDIT_LOG_IMMUTABLE', async () => {
      await expect(AuditLogModel.findOneAndDelete({ _id: dummyHexId })).rejects.toThrow(/AUDIT_LOG_IMMUTABLE/);
    });

    it('blocks query-level findOneAndReplace with AUDIT_LOG_IMMUTABLE', async () => {
      await expect(
        AuditLogModel.findOneAndReplace({ _id: dummyHexId }, { reason: 'Tamper' } as any),
      ).rejects.toThrow(/AUDIT_LOG_IMMUTABLE/);
    });

    it('blocks bulkWrite containing updateOne or deleteOne with AUDIT_LOG_IMMUTABLE', () => {
      expect(() =>
        AuditLogModel.bulkWrite([
          {
            updateOne: {
              filter: { _id: dummyHexId },
              update: { $set: { reason: 'Tamper' } },
            },
          },
        ]),
      ).toThrow(/AUDIT_LOG_IMMUTABLE: Audit log records cannot be modified or deleted via bulkWrite/);

      expect(() =>
        AuditLogModel.bulkWrite([
          {
            deleteOne: {
              filter: { _id: dummyHexId },
            },
          },
        ]),
      ).toThrow(/AUDIT_LOG_IMMUTABLE: Audit log records cannot be modified or deleted via bulkWrite/);
    });

    it('blocks bulkSave containing existing documents (!doc.isNew) with AUDIT_LOG_IMMUTABLE', () => {
      const doc = createValidAuditDoc();
      doc.isNew = false;
      expect(() => AuditLogModel.bulkSave([doc])).toThrow(
        /AUDIT_LOG_IMMUTABLE: Audit log records cannot be modified via bulkSave/,
      );
    });
  });

  describe('9. Canonical Timestamp Validation & Preservation', () => {
    it('accepts a valid Date instance for canonical timestamp', () => {
      const historicalDate = new Date('2024-05-15T08:30:00.000Z');
      const doc = createValidAuditDoc({ timestamp: historicalDate });
      const err = doc.validateSync();
      expect(err).toBeUndefined();
      expect(doc.timestamp.toISOString()).toBe('2024-05-15T08:30:00.000Z');
    });

    it('rejects invalid or unparseable Date values for canonical timestamp', () => {
      const doc = createValidAuditDoc({ timestamp: new Date('invalid-date-string') });
      const err = doc.validateSync();
      expect(err?.errors['timestamp']).toBeDefined();
    });

    it('preserves historical event timestamp without overwriting it with current time', () => {
      const fixedHistoricalTime = new Date('2023-01-01T12:00:00.000Z');
      const doc = createValidAuditDoc({
        timestamp: fixedHistoricalTime,
      });
      expect(doc.timestamp.getTime()).toBe(fixedHistoricalTime.getTime());
    });
  });
});
