import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import mongoose, { Types, type ClientSession } from 'mongoose';
import {
  AuditLogService,
  AuditServiceError,
  ACTION_ENTITY_COMPATIBILITY,
} from '../src/services/audit/audit-log.service.js';
import {
  sanitizeAuditMetadata,
  sanitizeAuditChanges,
  ALLOWED_METADATA_KEYS,
  DENIED_PATTERNS,
} from '../src/services/audit/audit-redaction.js';
import { AuditLogModel } from '../src/models/audit-log.model.js';
import { withTransaction } from '../src/database/transaction.js';

describe('Stage AUD-2: Canonical Audit Logging Service & Transactional Integration', () => {
  const dummyHexId = new Types.ObjectId().toHexString();
  const dummyParentHexId = new Types.ObjectId().toHexString();

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. Canonical Audit Creation', () => {
    it('creates and returns a canonical audit log document for valid input', async () => {
      const saveSpy = vi.spyOn(AuditLogModel.prototype, 'save').mockImplementation(async function (this: any) {
        this._id = new Types.ObjectId();
        return this;
      });

      const entry = await AuditLogService.recordEvent({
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
        reason: 'Operational compliance approval',
        changes: [
          {
            field: 'status',
            oldValue: 'PENDING_VERIFICATION',
            newValue: 'ACTIVE',
          },
        ],
        metadata: {
          ipAddress: '10.0.0.1',
          userAgent: 'Admin-Agent/1.0',
          correlationId: 'req-corr-999',
        },
      });

      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(entry.action).toBe('PARTNER_STATUS_CHANGED');
      expect(entry.actor.id).toBe(dummyHexId);
      expect(entry.actor.email).toBe('ops@thehomez.in');
      expect(entry.target.entityType).toBe('PARTNER');
      expect(entry.target.entityId).toBe(dummyHexId);
      expect(entry.reason).toBe('Operational compliance approval');
      expect(entry.source).toBeUndefined();
    });
  });

  describe('2. Transaction Session Propagation & Atomic Rollback', () => {
    it('propagates the existing MongoDB ClientSession to AuditLogModel.save', async () => {
      const mockSession = {
        inTransaction: vi.fn(() => true),
      } as unknown as ClientSession;

      const saveSpy = vi.spyOn(AuditLogModel.prototype, 'save').mockImplementation(async function (this: any, opts?: any) {
        expect(opts?.session).toBe(mockSession);
        return this;
      });

      await AuditLogService.recordEvent(
        {
          action: 'CUSTOMER_STATUS_CHANGED',
          actor: {
            id: dummyHexId,
            type: 'STAFF',
            email: 'admin@thehomez.in',
          },
          target: {
            entityType: 'CUSTOMER',
            entityId: dummyHexId,
          },
          reason: 'Suspension for terms violation',
          changes: [
            {
              field: 'status',
              oldValue: 'ACTIVE',
              newValue: 'SUSPENDED',
            },
          ],
        },
        { session: mockSession },
      );

      expect(saveSpy).toHaveBeenCalledWith({ session: mockSession });
    });

    it('rolls back parent mutation and audit write together when audit write fails (BR-018)', async () => {
      let transactionAborted = false;
      let mutationCompleted = false;

      const mockSession = {
        startTransaction: vi.fn(),
        commitTransaction: vi.fn(),
        abortTransaction: vi.fn(async () => {
          transactionAborted = true;
        }),
        endSession: vi.fn(async () => {}),
        inTransaction: vi.fn(() => true),
      } as unknown as ClientSession;

      vi.spyOn(mongoose, 'startSession').mockResolvedValue(mockSession);

      // Mock save failure on AuditLogModel
      vi.spyOn(AuditLogModel.prototype, 'save').mockRejectedValue(
        new Error('AUDIT_WRITE_DB_FAILURE'),
      );

      await expect(
        withTransaction(async (session) => {
          mutationCompleted = true; // Business mutation executed inside transaction
          await AuditLogService.recordEvent(
            {
              action: 'PARTNER_STATUS_CHANGED',
              actor: {
                id: dummyHexId,
                type: 'STAFF',
              },
              target: {
                entityType: 'PARTNER',
                entityId: dummyHexId,
              },
              reason: 'Valid reason for audit',
            },
            { session },
          );
        }),
      ).rejects.toThrow('AUDIT_WRITE_DB_FAILURE');

      expect(mutationCompleted).toBe(true);
      expect(transactionAborted).toBe(true);
    });
  });

  describe('3. Actor & Entity Validation', () => {
    it('rejects invalid actor ID for human actors', async () => {
      await expect(
        AuditLogService.recordEvent({
          action: 'PARTNER_STATUS_CHANGED',
          actor: {
            id: 'invalid-actor-id',
            type: 'STAFF',
          },
          target: {
            entityType: 'PARTNER',
            entityId: dummyHexId,
          },
        }),
      ).rejects.toThrow(AuditServiceError);
    });

    it('rejects invalid target entityId', async () => {
      await expect(
        AuditLogService.recordEvent({
          action: 'CUSTOMER_STATUS_CHANGED',
          actor: {
            id: dummyHexId,
            type: 'STAFF',
          },
          target: {
            entityType: 'CUSTOMER',
            entityId: 'bad-target-id',
          },
        }),
      ).rejects.toThrow(/Target entityId must be a valid 24-character/);
    });

    it('rejects reason exceeding 500 characters', async () => {
      await expect(
        AuditLogService.recordEvent({
          action: 'CUSTOMER_STATUS_CHANGED',
          actor: {
            id: dummyHexId,
            type: 'STAFF',
          },
          target: {
            entityType: 'CUSTOMER',
            entityId: dummyHexId,
          },
          reason: 'r'.repeat(501),
        }),
      ).rejects.toThrow(/Audit reason cannot exceed 500 characters/);
    });
  });

  describe('4. Unsupported Action & Entity Combinations', () => {
    it('rejects action incompatible with entity classification', async () => {
      await expect(
        AuditLogService.recordEvent({
          action: 'ORDER_CANCELLED',
          actor: {
            id: dummyHexId,
            type: 'STAFF',
          },
          target: {
            entityType: 'PARTNER', // Incompatible: ORDER_CANCELLED requires ORDER
            entityId: dummyHexId,
          },
        }),
      ).rejects.toThrow(/is incompatible with target entityType/);
    });

    it('rejects unapproved speculative action codes', async () => {
      await expect(
        AuditLogService.recordEvent({
          action: 'SPECULATIVE_FINANCE_ACTION' as any,
          actor: {
            id: dummyHexId,
            type: 'STAFF',
          },
          target: {
            entityType: 'PARTNER',
            entityId: dummyHexId,
          },
        }),
      ).rejects.toThrow(/Unsupported audit action/);
    });
  });

  describe('5. PII Redaction Pipeline', () => {
    it('strips phone numbers and unapproved metadata from audit metadata', () => {
      const rawMetadata = {
        staffEmail: 'staff@thehomez.in',
        staffPhone: '+919876543210',
        phone: '+919876543210',
        customerPhone: '+919876543210',
        ipAddress: '10.0.0.1',
        userAgent: 'Mozilla/5.0',
        correlationId: 'corr-123',
        arbitraryUnapprovedKey: 'should-be-omitted',
        passwordHash: 'secret_hash_value',
        token: 'jwt.token.here',
      };

      const sanitized = sanitizeAuditMetadata(rawMetadata);

      expect(sanitized).toBeDefined();
      expect(sanitized?.['staffEmail']).toBe('staff@thehomez.in');
      expect(sanitized?.['ipAddress']).toBe('10.0.0.1');
      expect(sanitized?.['userAgent']).toBe('Mozilla/5.0');
      expect(sanitized?.['correlationId']).toBe('corr-123');

      // Assert that phone, passwords, tokens and unapproved keys are completely stripped
      expect(sanitized?.['staffPhone']).toBeUndefined();
      expect(sanitized?.['phone']).toBeUndefined();
      expect(sanitized?.['customerPhone']).toBeUndefined();
      expect(sanitized?.['passwordHash']).toBeUndefined();
      expect(sanitized?.['token']).toBeUndefined();
      expect(sanitized?.['arbitraryUnapprovedKey']).toBeUndefined();
    });

    it('strips signed URLs with query credentials from metadata', () => {
      const rawMetadata = {
        correlationId: 'corr-456',
        storageKey: 'doc_uuid_123',
        signedUrl: 'https://res.cloudinary.com/thehomez/image/upload?token=secret123&signature=abc',
      };

      const sanitized = sanitizeAuditMetadata(rawMetadata);
      expect(sanitized?.['correlationId']).toBe('corr-456');
      expect(sanitized?.['storageKey']).toBe('doc_uuid_123');
      expect(sanitized?.['signedUrl']).toBeUndefined();
    });

    it('rejects sensitive credential field names in audit field changes', () => {
      expect(() =>
        sanitizeAuditChanges([
          {
            field: 'password',
            oldValue: 'oldHash',
            newValue: 'newHash',
          },
        ]),
      ).toThrow(/Sensitive field "password" is forbidden in audit changes/);

      expect(() =>
        sanitizeAuditChanges([
          {
            field: 'refreshToken',
            oldValue: 'tok1',
            newValue: 'tok2',
          },
        ]),
      ).toThrow(/Sensitive field "refreshToken" is forbidden in audit changes/);
    });

    it('redacts signed URLs in change string values', () => {
      const sanitized = sanitizeAuditChanges([
        {
          field: 'documentLink',
          oldValue: 'https://storage.provider.com/file.pdf?Signature=abc&Expires=123',
          newValue: 'https://storage.provider.com/file2.pdf?token=xyz',
        },
      ]);

      expect(sanitized?.[0].oldValue).toBe('[REDACTED_SIGNED_URL]');
      expect(sanitized?.[0].newValue).toBe('[REDACTED_SIGNED_URL]');
    });

    it('preserves explicitly allowed sha256Hash in metadata while sanitizing unapproved keys', () => {
      const rawMetadata = {
        sha256Hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        originalFilename: 'partner-document.pdf',
        fileSizeBytes: 2048576,
        storageKey: 'storage-key-123',
        documentType: 'GST_CERTIFICATE',
        passwordHash: 'secret_hash_value',
        salt: 'secret_salt',
        token: 'jwt.token.value',
        secret: 'api_secret_key',
        randomUnapprovedKey: 'unapproved',
      };

      const sanitized = sanitizeAuditMetadata(rawMetadata);

      expect(sanitized).toBeDefined();
      expect(sanitized?.['sha256Hash']).toBe(
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      );
      expect(sanitized?.['originalFilename']).toBe('partner-document.pdf');
      expect(sanitized?.['fileSizeBytes']).toBe(2048576);
      expect(sanitized?.['storageKey']).toBe('storage-key-123');
      expect(sanitized?.['documentType']).toBe('GST_CERTIFICATE');

      // Credentials and unapproved keys are completely stripped
      expect(sanitized?.['passwordHash']).toBeUndefined();
      expect(sanitized?.['salt']).toBeUndefined();
      expect(sanitized?.['token']).toBeUndefined();
      expect(sanitized?.['secret']).toBeUndefined();
      expect(sanitized?.['randomUnapprovedKey']).toBeUndefined();
    });

    it('rejects passwordHash, credential hashes, salts, and secrets in audit changes while permitting sha256Hash', () => {
      expect(() =>
        sanitizeAuditChanges([
          {
            field: 'passwordHash',
            oldValue: 'oldHashVal',
            newValue: 'newHashVal',
          },
        ]),
      ).toThrow(/Sensitive field "passwordHash" is forbidden in audit changes/);

      expect(() =>
        sanitizeAuditChanges([
          {
            field: 'credentialHash',
            oldValue: 'h1',
            newValue: 'h2',
          },
        ]),
      ).toThrow(/Sensitive field "credentialHash" is forbidden in audit changes/);

      expect(() =>
        sanitizeAuditChanges([
          {
            field: 'salt',
            oldValue: 'salt1',
            newValue: 'salt2',
          },
        ]),
      ).toThrow(/Sensitive field "salt" is forbidden in audit changes/);

      expect(() =>
        sanitizeAuditChanges([
          {
            field: 'token',
            oldValue: 'tok1',
            newValue: 'tok2',
          },
        ]),
      ).toThrow(/Sensitive field "token" is forbidden in audit changes/);

      expect(() =>
        sanitizeAuditChanges([
          {
            field: 'secretKey',
            oldValue: 's1',
            newValue: 's2',
          },
        ]),
      ).toThrow(/Sensitive field "secretKey" is forbidden in audit changes/);

      // sha256Hash in change records is permitted (e.g. document content digest verification)
      const sanitized = sanitizeAuditChanges([
        {
          field: 'sha256Hash',
          oldValue: 'aaaabbbbcccc',
          newValue: 'ddddeeeeffff',
        },
      ]);
      expect(sanitized).toBeDefined();
      expect(sanitized?.[0].field).toBe('sha256Hash');
    });
  });

  describe('6. Historical Timestamp Preservation & Runtime Provenance Isolation', () => {
    it('preserves supplied historical timestamp with millisecond precision', async () => {
      const historicalDate = new Date('2024-03-10T14:30:15.123Z');
      vi.spyOn(AuditLogModel.prototype, 'save').mockImplementation(async function (this: any) {
        return this;
      });

      const entry = await AuditLogService.recordEvent({
        timestamp: historicalDate,
        action: 'PRICING_UPDATED',
        actor: {
          id: dummyHexId,
          type: 'STAFF',
        },
        target: {
          entityType: 'PRICING',
          entityId: dummyHexId,
        },
        reason: 'Backfill event',
      });

      expect(entry.timestamp.toISOString()).toBe('2024-03-10T14:30:15.123Z');
    });

    it('keeps runtime events strictly free of migration provenance when omitted', async () => {
      vi.spyOn(AuditLogModel.prototype, 'save').mockImplementation(async function (this: any) {
        return this;
      });

      const entry = await AuditLogService.recordEvent({
        action: 'CUSTOMER_B2B_VERIFIED',
        actor: {
          id: dummyHexId,
          type: 'STAFF',
        },
        target: {
          entityType: 'CUSTOMER',
          entityId: dummyHexId,
        },
        reason: 'Verified GSTIN and corporate KYC',
      });

      expect(entry.source).toBeUndefined();
    });

    it('persists runtime dual-write provenance matching legacy record ID when provided', async () => {
      const legacyId = new Types.ObjectId().toHexString();
      let capturedDoc: any = null;

      vi.spyOn(AuditLogModel.prototype, 'save').mockImplementation(async function (this: any) {
        capturedDoc = this;
        return this;
      });

      const entry = await AuditLogService.recordEvent({
        action: 'CUSTOMER_STATUS_CHANGED',
        actor: {
          id: dummyHexId,
          type: 'STAFF',
        },
        target: {
          entityType: 'CUSTOMER',
          entityId: dummyHexId,
        },
        reason: 'Customer suspended',
        source: {
          collection: 'customer_audit_logs',
          id: legacyId,
        },
      });

      expect(entry.source).toBeDefined();
      expect(entry.source?.collection).toBe('customer_audit_logs');
      expect(entry.source?.id).toBe(legacyId);
      expect(capturedDoc.source.collection).toBe('customer_audit_logs');
      expect(capturedDoc.source.id).toBe(legacyId);
    });
  });
});
