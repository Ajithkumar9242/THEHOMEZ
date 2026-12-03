import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import type { Application } from 'express';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/database.js';
import { PartnerModel, type IPartnerDocument } from '../src/models/partner.model.js';
import { UserModel, type IUserDocument } from '../src/models/user.model.js';
import { RoleModel } from '../src/models/role.model.js';
import { PartnerAuditLogModel } from '../src/models/partner-audit-log.model.js';
import {
  StorageCleanupJobModel,
  StorageCleanupStatus,
  StorageCleanupTriggerReason,
} from '../src/models/storage-cleanup-job.model.js';
import { AuditLogModel } from '../src/models/audit-log.model.js';
import { AuditLogService } from '../src/services/audit/audit-log.service.js';
import { cloudinaryPrivateStorageAdapter } from '../src/services/storage/cloudinary-private-storage.service.js';
import { storageCleanupService } from '../src/services/storage/storage-cleanup.service.js';
import { TokenService } from '../src/services/token/token.service.js';
import { TestFixtureRegistry } from './setup.js';
import {
  DocumentReviewStatus,
  DocumentScanStatus,
  ManualSecurityReviewStatus,
  PartnerDocumentType,
  PermissionCode,
  UserStatus,
  UserType,
} from '@thehomez/shared-types';

describe('AUD-4B Slice 6: Upload & Storage Cleanup Canonical Audit Integration Tests', () => {
  let app: Application;
  let tokenService: TokenService;
  let staffUser: IUserDocument;
  let staffToken: string;
  let partnerDoc: IPartnerDocument;

  const createdRoleIds: Types.ObjectId[] = [];
  const createdUserIds: Types.ObjectId[] = [];
  const createdPartnerIds: Types.ObjectId[] = [];
  const createdJobIds: Types.ObjectId[] = [];

  const runSeed = `${Date.now().toString(36).slice(-4)}${Math.floor(10 + Math.random() * 90)}`;
  const roleTag = runSeed.toUpperCase();
  const phonePrefix = `+915${Math.floor(10000 + Math.random() * 89999)}`;
  let seq = 100;
  const uniquePhone = () => `${phonePrefix}${String(++seq).padStart(4, '0')}`;

  const validPdfBuffer = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF');

  beforeAll(async () => {
    await connectDatabase(undefined, { serverSelectionTimeoutMS: 30000 });
    app = createApp();
    tokenService = new TokenService();

    PartnerModel.schema.post('save', function (doc: any) {
      if (doc && doc._id) createdPartnerIds.push(doc._id);
    });
    UserModel.schema.post('save', function (doc: any) {
      if (doc && doc._id) createdUserIds.push(doc._id);
    });
    StorageCleanupJobModel.schema.post('save', function (doc: any) {
      if (doc && doc._id) createdJobIds.push(doc._id);
    });

    const role = await RoleModel.create({
      code: `AUD4B_S6_ADMIN_${roleTag}`,
      name: 'AUD-4B Slice 6 Upload & Storage Admin',
      userType: UserType.STAFF,
      isSystemManaged: false,
      permissions: [
        PermissionCode.PARTNER_READ,
        PermissionCode.PARTNER_WRITE,
        PermissionCode.PARTNER_VERIFY,
        PermissionCode.SETTINGS_WRITE,
      ],
    });
    createdRoleIds.push(role._id);

    staffUser = await UserModel.create({
      phone: uniquePhone(),
      email: `aud4b-s6-staff-${runSeed}@thehomez.in`,
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: [role.code],
    });
    staffToken = tokenService.signAccessToken(staffUser, 'session-aud4b-s6');

    partnerDoc = await PartnerModel.create({
      businessName: `AUD4B S6 Partner ${roleTag}`,
      legalName: `AUD4B S6 Legal ${roleTag} Pvt Ltd`,
      phone: uniquePhone(),
      status: 'ACTIVE',
    });
  });

  afterAll(async () => {
    const regJobIds = TestFixtureRegistry.getInstance().getRegisteredIds('StorageCleanupJob');
    const allJobIds = [...createdJobIds, ...regJobIds];
    if (allJobIds.length > 0) {
      await StorageCleanupJobModel.deleteMany({ _id: { $in: allJobIds } });
    }

    const regPartnerIds = TestFixtureRegistry.getInstance().getRegisteredIds('Partner');
    const allPartnerIds = [...createdPartnerIds, ...regPartnerIds];
    if (allPartnerIds.length > 0) {
      await PartnerModel.deleteMany({ _id: { $in: allPartnerIds } });
    }

    const regUserIds = TestFixtureRegistry.getInstance().getRegisteredIds('User');
    const allUserIds = [...createdUserIds, ...regUserIds];
    if (allUserIds.length > 0) {
      await UserModel.deleteMany({ _id: { $in: allUserIds } });
    }

    if (createdRoleIds.length > 0) {
      await RoleModel.deleteMany({ _id: { $in: createdRoleIds } });
    }

    await disconnectDatabase();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(TokenService.prototype, 'validateAdminSession').mockResolvedValue({
      _id: 'session-aud4b-s6',
      userId: staffUser._id,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 86400000),
      lastActivityAt: new Date(),
    } as any);
  });

  it('1. PARTNER_DOCUMENT_UPLOADED: dual-writes with exact provenance, redaction, and COMMITTED tag', async () => {
    const storageKey = `thehomez-private/partners/${partnerDoc._id.toHexString()}/gst_${runSeed}_${++seq}.pdf`;
    vi.spyOn(cloudinaryPrivateStorageAdapter, 'uploadPrivateDocument').mockResolvedValue({
      storageKey,
      bytes: validPdfBuffer.length,
      mimeType: 'application/pdf',
    });
    const tagSpy = vi
      .spyOn(cloudinaryPrivateStorageAdapter, 'updateObjectTags')
      .mockResolvedValue(true);

    const res = await request(app)
      .post('/api/v1/admin/uploads/document')
      .set('Authorization', `Bearer ${staffToken}`)
      .attach('file', validPdfBuffer, 'gst-cert.pdf')
      .field('partnerId', partnerDoc._id.toHexString())
      .field('documentType', PartnerDocumentType.GST_CERTIFICATE);

    expect(res.status).toBe(201);
    const uploadedDocId = res.body.data.document.id;
    expect(tagSpy).toHaveBeenCalledWith(storageKey, { status: 'COMMITTED' });

    const legacyAudit = await PartnerAuditLogModel.findOne({
      partnerId: partnerDoc._id,
      action: 'PARTNER_DOCUMENT_UPLOADED',
      'newState.documentId': new Types.ObjectId(uploadedDocId),
    }).lean();
    expect(legacyAudit).toBeTruthy();

    const canonical = await AuditLogModel.findOne({
      'source.collection': 'partner_audit_logs',
      'source.id': legacyAudit!._id.toString(),
    }).lean();
    expect(canonical).toBeTruthy();
    expect(canonical!.action).toBe('PARTNER_DOCUMENT_UPLOADED');
    expect(canonical!.actor.id).toBe(staffUser._id.toString());
    expect(canonical!.actor.type).toBe('STAFF');
    expect(canonical!.actor.email).toBe(staffUser.email);
    expect(canonical!.target.entityType).toBe('PARTNER');
    expect(canonical!.target.entityId).toBe(partnerDoc._id.toString());
    expect(canonical!.changes).toEqual([
      { field: 'documents', oldValue: null, newValue: uploadedDocId },
    ]);

    // Verify redaction: no staffPhone, no private storageKey path
    const serialized = JSON.stringify(canonical);
    expect(serialized).not.toContain(staffUser.phone);
    expect(serialized).not.toContain(storageKey);
  });

  it('2. PARTNER_DOCUMENT_UPLOADED: rolls back MongoDB + triggers storage compensation on canonical audit failure', async () => {
    const storageKey = `thehomez-private/partners/${partnerDoc._id.toHexString()}/pan_fail_${runSeed}_${++seq}.pdf`;
    vi.spyOn(cloudinaryPrivateStorageAdapter, 'uploadPrivateDocument').mockResolvedValue({
      storageKey,
      bytes: validPdfBuffer.length,
      mimeType: 'application/pdf',
    });
    const tagSpy = vi
      .spyOn(cloudinaryPrivateStorageAdapter, 'updateObjectTags')
      .mockResolvedValue(true);
    const deleteSpy = vi
      .spyOn(cloudinaryPrivateStorageAdapter, 'deletePrivateDocument')
      .mockRejectedValue(new Error('Cloudinary delete network timeout'));
    const compSpy = vi.spyOn(storageCleanupService, 'recordCompensationFailure');

    vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
      new Error('Canonical audit store unavailable'),
    );

    const beforePartner = await PartnerModel.findById(partnerDoc._id).lean();
    const beforeDocCount = beforePartner!.documents?.length || 0;

    const res = await request(app)
      .post('/api/v1/admin/uploads/document')
      .set('Authorization', `Bearer ${staffToken}`)
      .attach('file', validPdfBuffer, 'pan-card.pdf')
      .field('partnerId', partnerDoc._id.toHexString())
      .field('documentType', PartnerDocumentType.PAN_CARD);

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('AUDIT_LOG_FAILED');

    // MongoDB transaction rolled back: no new document, no legacy audit
    const afterPartner = await PartnerModel.findById(partnerDoc._id).lean();
    expect(afterPartner!.documents?.length || 0).toBe(beforeDocCount);
    expect(tagSpy).not.toHaveBeenCalled();

    // External storage compensation triggered and persisted durable cleanup job
    expect(deleteSpy).toHaveBeenCalledWith(storageKey);
    expect(compSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        storageKey,
        triggerReason: StorageCleanupTriggerReason.UPLOAD_FAILED,
      }),
    );
    const compJob = await StorageCleanupJobModel.findOne({ storageKey }).lean();
    expect(compJob).toBeTruthy();
    expect(compJob!.status).toBe(StorageCleanupStatus.PENDING);
  });

  it('3. PARTNER_DOCUMENT_ACCESSED: denies signed URL release when canonical audit fails, succeeds when audit persists', async () => {
    const docId = new Types.ObjectId();
    const storageKey = `thehomez-private/partners/${partnerDoc._id.toHexString()}/bank_${runSeed}_${++seq}.pdf`;
    await PartnerModel.updateOne(
      { _id: partnerDoc._id },
      {
        $push: {
          documents: {
            _id: docId,
            documentType: PartnerDocumentType.BANK_PROOF,
            storageKey,
            originalFilename: 'bank-proof.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: validPdfBuffer.length,
            sha256Hash: 'a'.repeat(64),
            uploadedAt: new Date(),
            uploadedBy: staffUser._id,
            status: DocumentReviewStatus.APPROVED,
            scanStatus: DocumentScanStatus.CLEAN,
            scanGeneration: 1,
            manualSecurityReview: { status: ManualSecurityReviewStatus.NOT_REVIEWED },
            isDeleted: false,
          },
        },
      },
    );

    const signedUrl = `https://res.cloudinary.com/demo/authenticated/v1/${storageKey}?token=secret-sig-123`;
    vi.spyOn(cloudinaryPrivateStorageAdapter, 'generateExpiringSignedUrl').mockResolvedValue({
      downloadUrl: signedUrl,
      expiresAt: new Date(Date.now() + 300000),
    });

    // Fail canonical audit -> signed URL must NOT be returned
    vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
      new Error('Canonical audit store offline'),
    );
    const failRes = await request(app)
      .get(`/api/v1/admin/partners/${partnerDoc._id.toHexString()}/documents/${docId.toHexString()}/signed-url`)
      .set('Authorization', `Bearer ${staffToken}`);

    expect(failRes.status).toBe(500);
    expect(failRes.body.error.code).toBe('AUDIT_LOG_FAILED');
    expect(JSON.stringify(failRes.body)).not.toContain(signedUrl);

    // Succeed -> returns signed URL and records canonical PARTNER_DOCUMENT_ACCESSED without leaking URL/token
    vi.restoreAllMocks();
    vi.spyOn(TokenService.prototype, 'validateAdminSession').mockResolvedValue({
      _id: 'session-aud4b-s6',
      userId: staffUser._id,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 86400000),
      lastActivityAt: new Date(),
    } as any);
    vi.spyOn(cloudinaryPrivateStorageAdapter, 'generateExpiringSignedUrl').mockResolvedValue({
      downloadUrl: signedUrl,
      expiresAt: new Date(Date.now() + 300000),
    });

    const okRes = await request(app)
      .get(`/api/v1/admin/partners/${partnerDoc._id.toHexString()}/documents/${docId.toHexString()}/signed-url`)
      .set('Authorization', `Bearer ${staffToken}`);

    expect(okRes.status).toBe(200);
    expect(okRes.body.data.downloadUrl).toBe(signedUrl);

    const legacyAccess = await PartnerAuditLogModel.findOne({
      partnerId: partnerDoc._id,
      action: 'PARTNER_DOCUMENT_ACCESSED',
      'newState.documentId': docId,
    })
      .sort({ createdAt: -1 })
      .lean();
    expect(legacyAccess).toBeTruthy();

    const canonicalAccess = await AuditLogModel.findOne({
      'source.collection': 'partner_audit_logs',
      'source.id': legacyAccess!._id.toString(),
    }).lean();
    expect(canonicalAccess).toBeTruthy();
    expect(canonicalAccess!.action).toBe('PARTNER_DOCUMENT_ACCESSED');
    expect(JSON.stringify(canonicalAccess)).not.toContain('secret-sig-123');
    expect(JSON.stringify(canonicalAccess)).not.toContain(storageKey);
  });

  it('4. STORAGE_CLEANUP_JOB_RETRY_TRIGGERED: dual-writes with provenance, rolls back on failure, and enforces lease/provenance rules', async () => {
    const job = await StorageCleanupJobModel.create({
      storageKey: `thehomez-private/partners/${partnerDoc._id.toHexString()}/retry_${runSeed}_${++seq}.pdf`,
      partnerId: partnerDoc._id,
      documentId: new Types.ObjectId(),
      triggerReason: StorageCleanupTriggerReason.UPLOAD_FAILED,
      status: StorageCleanupStatus.FAILED,
      attempts: 3,
      maxAttempts: 5,
      lastError: 'token=leaked-cred-xyz',
      nextRetryAt: new Date(Date.now() + 60000),
    });

    // Canonical audit failure rolls back cleanup job state cleanly
    vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
      new Error('Canonical audit store failure'),
    );
    const failRes = await request(app)
      .post(`/api/v1/admin/storage/cleanup-jobs/${job._id.toHexString()}/retry`)
      .set('Authorization', `Bearer ${staffToken}`);

    expect(failRes.status).toBe(500);
    expect(failRes.body.error.code).toBe('AUDIT_LOG_FAILED');

    const rolledBackJob = await StorageCleanupJobModel.findById(job._id).lean();
    expect(rolledBackJob!.status).toBe(StorageCleanupStatus.FAILED);
    expect(rolledBackJob!.attempts).toBe(3);

    // Success path
    vi.restoreAllMocks();
    vi.spyOn(TokenService.prototype, 'validateAdminSession').mockResolvedValue({
      _id: 'session-aud4b-s6',
      userId: staffUser._id,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 86400000),
      lastActivityAt: new Date(),
    } as any);

    const okRes = await request(app)
      .post(`/api/v1/admin/storage/cleanup-jobs/${job._id.toHexString()}/retry`)
      .set('Authorization', `Bearer ${staffToken}`);

    expect(okRes.status).toBe(200);
    expect(okRes.body.data.job.status).toBe(StorageCleanupStatus.PENDING);
    expect(okRes.body.data.job.attempts).toBe(0);

    const legacyRetry = await PartnerAuditLogModel.findOne({
      action: 'STORAGE_CLEANUP_JOB_RETRY_TRIGGERED',
      'newState.jobId': job._id.toString(),
    }).lean();
    expect(legacyRetry).toBeTruthy();

    const canonicalRetry = await AuditLogModel.findOne({
      'source.collection': 'partner_audit_logs',
      'source.id': legacyRetry!._id.toString(),
    }).lean();
    expect(canonicalRetry).toBeTruthy();
    expect(canonicalRetry!.action).toBe('STORAGE_CLEANUP_JOB_RETRY_TRIGGERED');
    expect(canonicalRetry!.target.entityType).toBe('SYSTEM_STORAGE');
    expect(canonicalRetry!.target.entityId).toBe(job._id.toString());
    expect(canonicalRetry!.target.parentEntityType).toBe('PARTNER');
    expect(canonicalRetry!.target.parentEntityId).toBe(partnerDoc._id.toString());
    expect(canonicalRetry!.changes).toEqual([
      { field: 'status', oldValue: StorageCleanupStatus.FAILED, newValue: StorageCleanupStatus.PENDING },
      { field: 'attempts', oldValue: 3, newValue: 0 },
    ]);
    expect(JSON.stringify(canonicalRetry)).not.toContain('leaked-cred-xyz');
    expect(JSON.stringify(canonicalRetry)).not.toContain(job.storageKey);

    // Duplicate provenance is rejected by uniq_audit_source_provenance
    await expect(
      AuditLogService.recordEvent({
        action: 'STORAGE_CLEANUP_JOB_RETRY_TRIGGERED',
        actor: { id: staffUser._id.toString(), type: 'STAFF', email: staffUser.email },
        target: { entityType: 'SYSTEM_STORAGE', entityId: job._id.toString() },
        source: canonicalRetry!.source,
      }),
    ).rejects.toThrow(/E11000|duplicate key/i);
  });

  it('5. StorageCleanupService WAL fallback remains intact when MongoDB queue persistence fails', async () => {
    const tmpWalDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aud4b-s6-wal-'));
    const origWalDir = process.env.STORAGE_WAL_DIR;
    process.env.STORAGE_WAL_DIR = tmpWalDir;

    try {
      const { StorageCleanupService } = await import('../src/services/storage/storage-cleanup.service.js');
      const localCleanupSvc = new StorageCleanupService();
      vi.spyOn(StorageCleanupJobModel, 'findOneAndUpdate').mockRejectedValueOnce(
        new Error('MongoDB primary unreachable'),
      );

      const storageKey = `thehomez-private/partners/wal_test_${runSeed}.pdf`;
      await localCleanupSvc.recordCompensationFailure({
        storageKey,
        partnerId: partnerDoc._id,
        triggerReason: StorageCleanupTriggerReason.UPLOAD_FAILED,
        error: 'Compensating delete failed',
      });

      const walContent = fs.readFileSync(localCleanupSvc.getWalFilePath(), 'utf8');
      expect(walContent).toContain(storageKey);
    } finally {
      if (origWalDir === undefined) {
        delete process.env.STORAGE_WAL_DIR;
      } else {
        process.env.STORAGE_WAL_DIR = origWalDir;
      }
      fs.rmSync(tmpWalDir, { recursive: true, force: true });
    }
  });
});
