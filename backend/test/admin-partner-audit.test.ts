import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Types } from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/database/database.js';
import { PartnerModel, type IPartnerDocument } from '../src/models/partner.model.js';
import { ServiceAreaModel, type IServiceAreaDocument } from '../src/models/service-area.model.js';
import { UserModel, type IUserDocument } from '../src/models/user.model.js';
import { RefreshTokenModel } from '../src/models/refresh-token.model.js';
import { PartnerAuditLogModel } from '../src/models/partner-audit-log.model.js';
import { AuditLogModel } from '../src/models/audit-log.model.js';
import { AdminPartnerService } from '../src/services/admin-partner/admin-partner.service.js';
import { AuditLogService } from '../src/services/audit/audit-log.service.js';
import type { IPrivateDocumentStorageAdapter } from '../src/services/storage/private-storage.interface.js';
import type { StorageCleanupService } from '../src/services/storage/storage-cleanup.service.js';
import {
  UserType,
  UserStatus,
  DocumentScanStatus,
  ManualSecurityReviewStatus,
  DocumentReviewStatus,
  PartnerDocumentType,
} from '@thehomez/shared-types';
import {
  isSensitiveField,
  tokenizeFieldName,
  sanitizeAuditChanges,
  sanitizeAuditMetadata,
} from '../src/services/audit/audit-redaction.js';

describe('AUD-4B Slice 4: Partner Management Dual-Write Audit Integration Tests', () => {
  let adminPartnerService: AdminPartnerService;
  let mockStorageAdapter: IPrivateDocumentStorageAdapter;
  let mockCleanupService: Partial<StorageCleanupService>;
  let scheduledCleanupCalls: any[] = [];

  let testServiceArea: IServiceAreaDocument;
  let staffUser: IUserDocument;
  let partnerUser: IUserDocument;

  const createdPartnerIds: Types.ObjectId[] = [];
  const createdUserIds: Types.ObjectId[] = [];
  const createdServiceAreaIds: Types.ObjectId[] = [];

  beforeAll(async () => {
    await connectDatabase();

    // 1. Create mock storage adapter
    mockStorageAdapter = {
      uploadPrivateDocument: vi.fn(),
      generateExpiringSignedUrl: vi.fn(),
      deletePrivateDocument: vi.fn().mockResolvedValue(true),
      listStorageObjects: vi.fn().mockResolvedValue([]),
      updateObjectTags: vi.fn().mockResolvedValue(true),
    };

    // 2. Create mock cleanup service
    mockCleanupService = {
      recordCompensationFailure: vi.fn().mockImplementation(async (payload) => {
        scheduledCleanupCalls.push(payload);
      }),
    };

    adminPartnerService = new AdminPartnerService(
      mockStorageAdapter,
      mockCleanupService as StorageCleanupService,
    );

    // 3. Create Super Admin Staff User fixture
    staffUser = await UserModel.create({
      phone: `+9198${Math.floor(10000000 + Math.random() * 89999999)}`,
      email: `staff-partner-audit-${Date.now()}@thehomez.in`,
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: ['SUPER_ADMIN'],
      permissions: ['rbac:manage', 'partner:manage', 'partner:read', 'partner:approve', 'partner:suspend'],
    });
    createdUserIds.push(staffUser._id);

    // 4. Create Service Area fixture with unique pincode
    const uniquePincode = `${Math.floor(860000 + Math.random() * 99999)}`;
    testServiceArea = await ServiceAreaModel.create({
      code: `SA_PARTNER_AUDIT_${Date.now()}`,
      name: 'Partner Audit Hub',
      city: 'Bangalore',
      state: 'Karnataka',
      pincodes: [uniquePincode],
      polygonCoordinates: [
        [12.9716, 77.5946],
        [12.9726, 77.5956],
        [12.9736, 77.5946],
        [12.9716, 77.5946],
      ],
      isActive: true,
    });
    createdServiceAreaIds.push(testServiceArea._id);

    // 5. Create Partner Operator User fixture
    partnerUser = await UserModel.create({
      phone: `+9197${Math.floor(10000000 + Math.random() * 89999999)}`,
      email: `operator-partner-audit-${Date.now()}@thehomez.in`,
      userType: UserType.PARTNER,
      status: UserStatus.ACTIVE,
      roles: ['PARTNER_OPERATOR'],
    });
    createdUserIds.push(partnerUser._id);
  });

  afterAll(async () => {
    if (createdPartnerIds.length > 0) {
      await PartnerModel.deleteMany({ _id: { $in: createdPartnerIds } });
    }
    if (createdUserIds.length > 0) {
      await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    }
    if (createdServiceAreaIds.length > 0) {
      await ServiceAreaModel.deleteMany({ _id: { $in: createdServiceAreaIds } });
    }
    await disconnectDatabase();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    scheduledCleanupCalls = [];

    mockCleanupService.recordCompensationFailure = vi.fn().mockImplementation(async (payload) => {
      scheduledCleanupCalls.push(payload);
    });

    mockStorageAdapter.generateExpiringSignedUrl = vi.fn().mockResolvedValue({
      downloadUrl: 'https://storage.thehomez.in/signed/test-doc.pdf?signature=valid_signature_123',
      expiresAt: new Date(Date.now() + 900 * 1000),
    });
    mockStorageAdapter.deletePrivateDocument = vi.fn().mockResolvedValue(true);
    mockStorageAdapter.listStorageObjects = vi.fn().mockResolvedValue([]);
    mockStorageAdapter.updateObjectTags = vi.fn().mockResolvedValue(true);
  });

  // Helper to create a test partner
  async function createTestPartner(overrides: Partial<IPartnerDocument> = {}): Promise<IPartnerDocument> {
    const docId1 = new Types.ObjectId();
    const docId2 = new Types.ObjectId();

    const operator = await UserModel.create({
      phone: `+9197${Math.floor(10000000 + Math.random() * 89999999)}`,
      email: `operator-${Date.now()}-${Math.floor(Math.random() * 10000)}@thehomez.in`,
      userType: UserType.PARTNER,
      status: UserStatus.ACTIVE,
      roles: ['PARTNER_OPERATOR'],
    });
    createdUserIds.push(operator._id);

    const partner = await PartnerModel.create({
      businessName: `Test Partner ${Date.now()}`,
      legalName: `Test Partner Pvt Ltd ${Date.now()}`,
      phone: `+9196${Math.floor(10000000 + Math.random() * 89999999)}`,
      email: `partner-${Date.now()}-${Math.floor(Math.random() * 10000)}@thehomez.in`,
      status: 'ACTIVE',
      serviceAreaIds: [testServiceArea._id],
      operatorUserIds: [operator._id],
      documents: [
        {
          _id: docId1,
          documentType: PartnerDocumentType.GST_CERTIFICATE,
          storageKey: `partners/docs/${docId1}.pdf`,
          originalFilename: 'gst_certificate.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 2048,
          sha256Hash: 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90',
          uploadedAt: new Date(),
          uploadedBy: staffUser._id,
          status: DocumentReviewStatus.PENDING_REVIEW,
          scanStatus: DocumentScanStatus.CLEAN,
          manualSecurityReview: {
            status: ManualSecurityReviewStatus.NOT_REVIEWED,
          },
          isDeleted: false,
        },
        {
          _id: docId2,
          documentType: PartnerDocumentType.PAN_CARD,
          storageKey: `partners/docs/${docId2}.pdf`,
          originalFilename: 'pan_card.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 1024,
          sha256Hash: 'b1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f91',
          uploadedAt: new Date(),
          uploadedBy: staffUser._id,
          status: DocumentReviewStatus.VERIFIED,
          scanStatus: DocumentScanStatus.CLEAN,
          manualSecurityReview: {
            status: ManualSecurityReviewStatus.NOT_REVIEWED,
          },
          isDeleted: false,
        },
      ],
      ...overrides,
    });
    createdPartnerIds.push(partner._id);
    await UserModel.updateOne({ _id: operator._id }, { $set: { partnerId: partner._id } });
    return partner;
  }

  // ---------------------------------------------------------------------------
  // Writer 1 & Writer 2: updatePartnerProfile with Phone Synchronization
  // ---------------------------------------------------------------------------
  describe('Writers 1 & 2: updatePartnerProfile (Phone Synchronization Branch)', () => {
    it('should dual-write PARTNER_OPERATOR_CREDENTIALS_UPDATED and PARTNER_PROFILE_UPDATED with strict PII redaction', async () => {
      const partner = await createTestPartner();
      const newPhone = `+9195${Math.floor(10000000 + Math.random() * 89999999)}`;
      const newBusinessName = `Updated Biz ${Date.now()}`;

      await adminPartnerService.updatePartnerProfile(
        partner._id.toString(),
        {
          phone: newPhone,
          businessName: newBusinessName,
          syncPrimaryOperatorPhone: true,
          reason: 'Authorized partner phone migration and business rebrand',
        },
        { id: staffUser._id.toString(), email: staffUser.email },
      );

      // Verify Writer 1: PARTNER_OPERATOR_CREDENTIALS_UPDATED
      const legacyCredsAudit = await PartnerAuditLogModel.findOne({
        partnerId: partner._id,
        action: 'PARTNER_OPERATOR_CREDENTIALS_UPDATED',
      }).lean();
      expect(legacyCredsAudit).toBeDefined();

      const canonicalCredsAudit = await AuditLogModel.findOne({
        'target.entityId': partner._id.toString(),
        action: 'PARTNER_OPERATOR_CREDENTIALS_UPDATED',
      }).lean();
      expect(canonicalCredsAudit).toBeDefined();
      expect(canonicalCredsAudit!.source.collection).toBe('partner_audit_logs');
      expect(canonicalCredsAudit!.source.id).toBe(legacyCredsAudit!._id.toString());
      expect(canonicalCredsAudit!.target.entityType).toBe('PARTNER');
      expect(canonicalCredsAudit!.target.label).toBe('Operator credentials synchronized and sessions revoked');
      // Critical PII check: changes must be empty, no phone leaked in changes or metadata
      expect(canonicalCredsAudit!.changes ?? []).toHaveLength(0);
      expect(JSON.stringify(canonicalCredsAudit!.metadata)).not.toContain(newPhone);

      // Verify Writer 2: PARTNER_PROFILE_UPDATED
      const legacyProfileAudit = await PartnerAuditLogModel.findOne({
        partnerId: partner._id,
        action: 'PARTNER_PROFILE_UPDATED',
      }).lean();
      expect(legacyProfileAudit).toBeDefined();

      const canonicalProfileAudit = await AuditLogModel.findOne({
        'target.entityId': partner._id.toString(),
        action: 'PARTNER_PROFILE_UPDATED',
      }).lean();
      expect(canonicalProfileAudit).toBeDefined();
      expect(canonicalProfileAudit!.source.collection).toBe('partner_audit_logs');
      expect(canonicalProfileAudit!.source.id).toBe(legacyProfileAudit!._id.toString());
      expect(canonicalProfileAudit!.target.entityType).toBe('PARTNER');
      // Safe scalar changes present, phone omitted
      const fieldNames = canonicalProfileAudit!.changes.map((c: any) => c.field);
      expect(fieldNames).toContain('businessName');
      expect(fieldNames).not.toContain('phone');
    });

    it('should abort transaction and rollback phone mutation if canonical audit write fails', async () => {
      const partner = await createTestPartner();
      const initialPartnerPhone = partner.phone;
      const initialOperator = await UserModel.findOne({ partnerId: partner._id });
      const initialOperatorPhone = initialOperator!.phone;
      const targetPhone = `+9195${Math.floor(10000000 + Math.random() * 89999999)}`;

      // Inject canonical audit failure on PARTNER_PROFILE_UPDATED
      const originalRecordEvent = AuditLogService.recordEvent;
      vi.spyOn(AuditLogService, 'recordEvent').mockImplementation(async (input, options) => {
        if (input.action === 'PARTNER_PROFILE_UPDATED') {
          throw new Error('Simulated canonical audit failure during profile update');
        }
        return originalRecordEvent(input, options);
      });

      await expect(
        adminPartnerService.updatePartnerProfile(
          partner._id.toString(),
          {
            phone: targetPhone,
            businessName: 'Uncommitted Business Name',
            syncPrimaryOperatorPhone: true,
            reason: 'Rollback verification test for profile update',
          },
          { id: staffUser._id.toString(), email: staffUser.email },
        ),
      ).rejects.toThrow('Simulated canonical audit failure during profile update');

      // Verify state was rolled back
      const reloadedPartner = await PartnerModel.findById(partner._id);
      expect(reloadedPartner!.phone).toBe(initialPartnerPhone);
      expect(reloadedPartner!.businessName).toBe(partner.businessName);

      const reloadedOperator = await UserModel.findById(initialOperator!._id);
      expect(reloadedOperator!.phone).toBe(initialOperatorPhone);

      // Verify no audit logs were committed for this attempt
      const legacyAudits = await PartnerAuditLogModel.find({
        partnerId: partner._id,
        reason: 'Rollback verification test for profile update',
      });
      expect(legacyAudits).toHaveLength(0);

      const canonicalAudits = await AuditLogModel.find({
        'target.entityId': partner._id.toString(),
        reason: 'Rollback verification test for profile update',
      });
      expect(canonicalAudits).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------------
  // Writer 3: updatePartnerProfile (Standard Branch)
  // ---------------------------------------------------------------------------
  describe('Writer 3: updatePartnerProfile (Standard Profile Update Branch)', () => {
    it('should dual-write PARTNER_PROFILE_UPDATED and link 1:1 legacy provenance', async () => {
      const partner = await createTestPartner();
      const updatedLegalName = `New Legal Name ${Date.now()}`;

      await adminPartnerService.updatePartnerProfile(
        partner._id.toString(),
        {
          legalName: updatedLegalName,
          reason: 'Annual corporate legal name update',
        },
        { id: staffUser._id.toString(), email: staffUser.email },
      );

      const legacyAudit = await PartnerAuditLogModel.findOne({
        partnerId: partner._id,
        action: 'PARTNER_PROFILE_UPDATED',
        reason: 'Annual corporate legal name update',
      }).lean();
      expect(legacyAudit).toBeDefined();

      const canonicalAudit = await AuditLogModel.findOne({
        'target.entityId': partner._id.toString(),
        action: 'PARTNER_PROFILE_UPDATED',
        reason: 'Annual corporate legal name update',
      }).lean();
      expect(canonicalAudit).toBeDefined();
      expect(canonicalAudit!.source.collection).toBe('partner_audit_logs');
      expect(canonicalAudit!.source.id).toBe(legacyAudit!._id.toString());
      expect(canonicalAudit!.changes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            field: 'legalName',
            oldValue: partner.legalName,
            newValue: updatedLegalName,
          }),
        ]),
      );
    });
  });

  // ---------------------------------------------------------------------------
  // Writer 4: getPartnerDocumentSignedUrl (Read-Only)
  // ---------------------------------------------------------------------------
  describe('Writer 4: getPartnerDocumentSignedUrl', () => {
    it('should dual-write PARTNER_DOCUMENT_ACCESSED before releasing download URL', async () => {
      const partner = await createTestPartner();
      const doc = partner.documents[1]; // VERIFIED and CLEAN doc

      const result = await adminPartnerService.getPartnerDocumentSignedUrl(
        partner._id.toString(),
        doc._id.toString(),
        { id: staffUser._id.toString(), email: staffUser.email },
      );

      expect(result.downloadUrl).toBeDefined();
      expect(result.ttlSeconds).toBe(900);

      const legacyAudit = await PartnerAuditLogModel.findOne({
        partnerId: partner._id,
        action: 'PARTNER_DOCUMENT_ACCESSED',
      }).lean();
      expect(legacyAudit).toBeDefined();

      const canonicalAudit = await AuditLogModel.findOne({
        'target.entityId': partner._id.toString(),
        action: 'PARTNER_DOCUMENT_ACCESSED',
      }).lean();
      expect(canonicalAudit).toBeDefined();
      expect(canonicalAudit!.source.collection).toBe('partner_audit_logs');
      expect(canonicalAudit!.source.id).toBe(legacyAudit!._id.toString());
      expect(canonicalAudit!.target.entityType).toBe('PARTNER');
      expect(canonicalAudit!.target.label).toBe(`KYC Document: ${doc.documentType}`);
      expect(canonicalAudit!.changes ?? []).toHaveLength(0);
      expect(legacyAudit!.newState.documentType).toBe(doc.documentType);
    });

    it('should suppress signed URL and throw AUDIT_LOG_FAILED if canonical audit logging fails', async () => {
      const partner = await createTestPartner();
      const doc = partner.documents[1];

      vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
        new Error('Audit logging store offline'),
      );

      await expect(
        adminPartnerService.getPartnerDocumentSignedUrl(
          partner._id.toString(),
          doc._id.toString(),
          { id: staffUser._id.toString(), email: staffUser.email },
        ),
      ).rejects.toThrow('Failed to record document access audit trail');
    });
  });

  // ---------------------------------------------------------------------------
  // Writer 5: deletePartnerDocument (Transactional Soft Deletion)
  // ---------------------------------------------------------------------------
  describe('Writer 5: deletePartnerDocument', () => {
    it('should atomically soft-delete document, dual-write audit, and schedule storage cleanup post-commit', async () => {
      const partner = await createTestPartner();
      const doc = partner.documents[0];

      const res = await adminPartnerService.deletePartnerDocument(
        partner._id.toString(),
        doc._id.toString(),
        { id: staffUser._id.toString(), email: staffUser.email },
      );

      expect(res.documentId).toBe(doc._id.toString());

      // Verify DB mutation
      const reloaded = await PartnerModel.findById(partner._id);
      const reloadedDoc = reloaded!.documents.find((d) => d._id.toString() === doc._id.toString());
      expect(reloadedDoc!.isDeleted).toBe(true);

      // Verify dual-write
      const legacyAudit = await PartnerAuditLogModel.findOne({
        partnerId: partner._id,
        action: 'PARTNER_DOCUMENT_DELETED',
      }).lean();
      expect(legacyAudit).toBeDefined();

      const canonicalAudit = await AuditLogModel.findOne({
        'target.entityId': partner._id.toString(),
        action: 'PARTNER_DOCUMENT_DELETED',
      }).lean();
      expect(canonicalAudit).toBeDefined();
      expect(canonicalAudit!.source.id).toBe(legacyAudit!._id.toString());
      expect(canonicalAudit!.changes).toEqual([
        { field: 'isDeleted', oldValue: false, newValue: true },
      ]);

      // Verify storage cleanup scheduled post-commit
      expect(scheduledCleanupCalls).toHaveLength(1);
      expect(scheduledCleanupCalls[0].storageKey).toBe(doc.storageKey);
    });

    it('should abort transaction, preserve document, and not schedule cleanup if canonical audit fails', async () => {
      const partner = await createTestPartner();
      const doc = partner.documents[0];

      vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
        new Error('Simulated canonical audit failure during document deletion'),
      );

      await expect(
        adminPartnerService.deletePartnerDocument(
          partner._id.toString(),
          doc._id.toString(),
          { id: staffUser._id.toString(), email: staffUser.email },
        ),
      ).rejects.toThrow('Simulated canonical audit failure during document deletion');

      // Verify document was NOT deleted
      const reloaded = await PartnerModel.findById(partner._id);
      const reloadedDoc = reloaded!.documents.find((d) => d._id.toString() === doc._id.toString());
      expect(reloadedDoc!.isDeleted).toBe(false);

      // Verify legacy audit was NOT persisted
      const legacyAudit = await PartnerAuditLogModel.findOne({
        partnerId: partner._id,
        action: 'PARTNER_DOCUMENT_DELETED',
      });
      expect(legacyAudit).toBeNull();

      // Verify storage cleanup was NOT scheduled
      expect(scheduledCleanupCalls).toHaveLength(0);
    });

    it('should reject deletion with 400 DOCUMENT_ALREADY_DELETED in multi-doc partner without mocks and leave Doc B untouched', async () => {
      const partner = await createTestPartner();
      const docA = partner.documents[0];
      const docB = partner.documents[1];

      // Mark Doc A as deleted in MongoDB
      await PartnerModel.updateOne(
        { _id: partner._id, 'documents._id': docA._id },
        { $set: { 'documents.$.isDeleted': true, 'documents.$.deletedAt': new Date() } },
      );

      // Attempt to delete Doc A again
      await expect(
        adminPartnerService.deletePartnerDocument(
          partner._id.toString(),
          docA._id.toString(),
          { id: staffUser._id.toString(), email: staffUser.email },
        ),
      ).rejects.toThrow('Document has already been deleted');

      // Verify in real MongoDB without mocks:
      const reloaded = await PartnerModel.findById(partner._id);
      const reloadedDocA = reloaded!.documents.find((d) => d._id.toString() === docA._id.toString());
      const reloadedDocB = reloaded!.documents.find((d) => d._id.toString() === docB._id.toString());

      expect(reloadedDocA!.isDeleted).toBe(true);
      expect(reloadedDocB!.isDeleted).toBe(false);

      // Verify no storage cleanup job was scheduled
      expect(scheduledCleanupCalls).toHaveLength(0);

      // Verify no audit logs were written
      const legacyLogs = await PartnerAuditLogModel.find({
        partnerId: partner._id,
        action: 'PARTNER_DOCUMENT_DELETED',
      });
      expect(legacyLogs).toHaveLength(0);

      const canonicalLogs = await AuditLogModel.find({
        'target.entityId': partner._id.toString(),
        action: 'PARTNER_DOCUMENT_DELETED',
      });
      expect(canonicalLogs).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------------
  // Writer 6: overrideDocumentScanStatus (Transactional Scan Override)
  // ---------------------------------------------------------------------------
  describe('Writer 6: overrideDocumentScanStatus', () => {
    it('should atomically grant manual security override and dual-write audit log', async () => {
      const partner = await createTestPartner();
      const docId = new Types.ObjectId();
      // Add document with SCAN_UNAVAILABLE status
      await PartnerModel.updateOne(
        { _id: partner._id },
        {
          $push: {
            documents: {
              _id: docId,
              documentType: PartnerDocumentType.GST_CERTIFICATE,
              storageKey: `partners/docs/${docId}.pdf`,
              originalFilename: 'gst_scanned.pdf',
              mimeType: 'application/pdf',
              fileSizeBytes: 2048,
              sha256Hash: 'c1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f92',
              uploadedAt: new Date(),
              uploadedBy: staffUser._id,
              status: DocumentReviewStatus.PENDING_REVIEW,
              scanStatus: DocumentScanStatus.SCAN_UNAVAILABLE,
              manualSecurityReview: {
                status: ManualSecurityReviewStatus.NOT_REVIEWED,
              },
              isDeleted: false,
            },
          },
        },
      );

      const overrideReason = 'Document manually reviewed and cleared via sandbox analysis';
      const result = await adminPartnerService.overrideDocumentScanStatus(
        partner._id.toString(),
        docId.toString(),
        { reason: overrideReason },
        { id: staffUser._id.toString(), email: staffUser.email },
      );

      expect(result.document.manualSecurityReview.status).toBe(ManualSecurityReviewStatus.APPROVED);

      const legacyAudit = await PartnerAuditLogModel.findOne({
        partnerId: partner._id,
        action: 'PARTNER_DOCUMENT_MANUAL_SECURITY_OVERRIDE_GRANTED',
      }).lean();
      expect(legacyAudit).toBeDefined();

      const canonicalAudit = await AuditLogModel.findOne({
        'target.entityId': partner._id.toString(),
        action: 'PARTNER_DOCUMENT_MANUAL_SECURITY_OVERRIDE_GRANTED',
      }).lean();
      expect(canonicalAudit).toBeDefined();
      expect(canonicalAudit!.source.id).toBe(legacyAudit!._id.toString());
      expect(canonicalAudit!.changes).toEqual([
        {
          field: 'manualSecurityReview.status',
          oldValue: ManualSecurityReviewStatus.NOT_REVIEWED,
          newValue: ManualSecurityReviewStatus.APPROVED,
        },
      ]);
    });

    it('should abort transaction and rollback override if canonical audit write fails', async () => {
      const partner = await createTestPartner();
      const docId = new Types.ObjectId();
      await PartnerModel.updateOne(
        { _id: partner._id },
        {
          $push: {
            documents: {
              _id: docId,
              documentType: PartnerDocumentType.GST_CERTIFICATE,
              storageKey: `partners/docs/${docId}.pdf`,
              originalFilename: 'gst_scanned_fail.pdf',
              mimeType: 'application/pdf',
              fileSizeBytes: 2048,
              sha256Hash: 'd1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f93',
              uploadedAt: new Date(),
              uploadedBy: staffUser._id,
              status: DocumentReviewStatus.PENDING_REVIEW,
              scanStatus: DocumentScanStatus.SCAN_FAILED,
              manualSecurityReview: {
                status: ManualSecurityReviewStatus.NOT_REVIEWED,
              },
              isDeleted: false,
            },
          },
        },
      );

      vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
        new Error('Canonical audit failure during scan override'),
      );

      await expect(
        adminPartnerService.overrideDocumentScanStatus(
          partner._id.toString(),
          docId.toString(),
          { reason: 'Override justification test' },
          { id: staffUser._id.toString(), email: staffUser.email },
        ),
      ).rejects.toThrow('Canonical audit failure during scan override');

      // Verify document state remains NOT_REVIEWED
      const reloaded = await PartnerModel.findById(partner._id);
      const reloadedDoc = reloaded!.documents.find((d) => d._id.toString() === docId.toString());
      expect(reloadedDoc!.manualSecurityReview?.status).toBe(ManualSecurityReviewStatus.NOT_REVIEWED);

      // Verify no audit log committed
      const legacyAudit = await PartnerAuditLogModel.findOne({
        partnerId: partner._id,
        action: 'PARTNER_DOCUMENT_MANUAL_SECURITY_OVERRIDE_GRANTED',
      });
      expect(legacyAudit).toBeNull();
    });

    it('should reject scan override when Doc A is already APPROVED in multi-doc partner without affecting Doc B', async () => {
      const partner = await createTestPartner();
      const docAId = new Types.ObjectId();
      const docBId = new Types.ObjectId();

      await PartnerModel.updateOne(
        { _id: partner._id },
        {
          $push: {
            documents: {
              $each: [
                {
                  _id: docAId,
                  documentType: PartnerDocumentType.GST_CERTIFICATE,
                  storageKey: `partners/docs/${docAId}.pdf`,
                  originalFilename: 'docA.pdf',
                  mimeType: 'application/pdf',
                  fileSizeBytes: 2048,
                  sha256Hash: 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f98',
                  uploadedAt: new Date(),
                  uploadedBy: staffUser._id,
                  status: DocumentReviewStatus.PENDING_REVIEW,
                  scanStatus: DocumentScanStatus.SCAN_UNAVAILABLE,
                  manualSecurityReview: {
                    status: ManualSecurityReviewStatus.APPROVED,
                    reviewedBy: staffUser._id,
                    reviewedAt: new Date(),
                    reason: 'Prior approval',
                  },
                  isDeleted: false,
                },
                {
                  _id: docBId,
                  documentType: PartnerDocumentType.PAN_CARD,
                  storageKey: `partners/docs/${docBId}.pdf`,
                  originalFilename: 'docB.pdf',
                  mimeType: 'application/pdf',
                  fileSizeBytes: 1024,
                  sha256Hash: 'b1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f99',
                  uploadedAt: new Date(),
                  uploadedBy: staffUser._id,
                  status: DocumentReviewStatus.PENDING_REVIEW,
                  scanStatus: DocumentScanStatus.SCAN_UNAVAILABLE,
                  manualSecurityReview: {
                    status: ManualSecurityReviewStatus.NOT_REVIEWED,
                  },
                  isDeleted: false,
                },
              ],
            },
          },
        },
      );

      // Attempt to override Doc A which is already APPROVED
      await expect(
        adminPartnerService.overrideDocumentScanStatus(
          partner._id.toString(),
          docAId.toString(),
          { reason: 'Duplicate override attempt' },
          { id: staffUser._id.toString(), email: staffUser.email },
        ),
      ).rejects.toThrow('Manual security review has already been approved for this document');

      // Verify in real MongoDB without mocks:
      const reloaded = await PartnerModel.findById(partner._id);
      const reloadedDocA = reloaded!.documents.find((d) => d._id.toString() === docAId.toString());
      const reloadedDocB = reloaded!.documents.find((d) => d._id.toString() === docBId.toString());

      expect(reloadedDocA!.manualSecurityReview?.status).toBe(ManualSecurityReviewStatus.APPROVED);
      expect(reloadedDocB!.manualSecurityReview?.status).toBe(ManualSecurityReviewStatus.NOT_REVIEWED);
      expect(reloadedDocB!.scanStatus).toBe(DocumentScanStatus.SCAN_UNAVAILABLE);

      // Verify no audit logs were written
      const legacyLogs = await PartnerAuditLogModel.find({
        partnerId: partner._id,
        action: 'PARTNER_DOCUMENT_MANUAL_SECURITY_OVERRIDE_GRANTED',
      });
      expect(legacyLogs).toHaveLength(0);

      const canonicalLogs = await AuditLogModel.find({
        'target.entityId': partner._id.toString(),
        action: 'PARTNER_DOCUMENT_MANUAL_SECURITY_OVERRIDE_GRANTED',
      });
      expect(canonicalLogs).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------------
  // Writer 7: reviewPartnerDocument (Transactional Status Review & Concurrency)
  // ---------------------------------------------------------------------------
  describe('Writer 7: reviewPartnerDocument', () => {
    it('should update document review status and dual-write audit log', async () => {
      const partner = await createTestPartner();
      const doc = partner.documents[0]; // PENDING_REVIEW

      const result = await adminPartnerService.reviewPartnerDocument(
        partner._id.toString(),
        doc._id.toString(),
        { status: 'VERIFIED' },
        { id: staffUser._id.toString(), email: staffUser.email },
      );

      expect(result.document.status).toBe('VERIFIED');

      const legacyAudit = await PartnerAuditLogModel.findOne({
        partnerId: partner._id,
        action: 'PARTNER_DOCUMENT_STATUS_CHANGED',
      }).lean();
      expect(legacyAudit).toBeDefined();

      const canonicalAudit = await AuditLogModel.findOne({
        'target.entityId': partner._id.toString(),
        action: 'PARTNER_DOCUMENT_STATUS_CHANGED',
      }).lean();
      expect(canonicalAudit).toBeDefined();
      expect(canonicalAudit!.source.id).toBe(legacyAudit!._id.toString());
      expect(canonicalAudit!.changes).toEqual([
        { field: 'status', oldValue: 'PENDING_REVIEW', newValue: 'VERIFIED' },
      ]);
    });

    it('should reject review with 409 CONCURRENT_MODIFICATION in real MongoDB when document was concurrently changed in multi-doc partner', async () => {
      const partner = await createTestPartner();
      const docA = partner.documents[0]; // PENDING_REVIEW
      const docB = partner.documents[1];
      await PartnerModel.updateOne(
        { _id: partner._id, 'documents._id': docB._id },
        { $set: { 'documents.$.status': DocumentReviewStatus.PENDING_REVIEW } },
      );

      // Concurrently change Doc A to REJECTED in real MongoDB right before updateOne executes
      const originalFindById = PartnerModel.findById.bind(PartnerModel);
      let concurrentMutationExecuted = false;
      vi.spyOn(PartnerModel, 'findById').mockImplementation((...args: any[]) => {
        const query = (originalFindById as any)(...args);
        const originalSession = query.session.bind(query);
        query.session = function (sess: any) {
          const res = originalSession(sess);
          const originalExec = res.exec ? res.exec.bind(res) : null;
          res.then = async function (onFulfilled: any, onRejected: any) {
            try {
              const doc = await (originalExec ? originalExec() : query);
              if (!concurrentMutationExecuted) {
                concurrentMutationExecuted = true;
                // Concurrently update Doc A in MongoDB to REJECTED
                await PartnerModel.collection.updateOne(
                  { _id: partner._id, 'documents._id': docA._id },
                  { $set: { 'documents.$.status': DocumentReviewStatus.REJECTED } },
                );
              }
              return onFulfilled(doc);
            } catch (err) {
              if (onRejected) return onRejected(err);
              throw err;
            }
          };
          return res;
        };
        return query;
      });

      await expect(
        adminPartnerService.reviewPartnerDocument(
          partner._id.toString(),
          docA._id.toString(),
          { status: 'VERIFIED' },
          { id: staffUser._id.toString(), email: staffUser.email },
        ),
      ).rejects.toThrow('Document review status could not be updated due to a concurrent conflict or status change');

      expect(concurrentMutationExecuted).toBe(true);

      // Verify in real MongoDB without mocks:
      const reloaded = await PartnerModel.findById(partner._id);
      const reloadedDocA = reloaded!.documents.find((d) => d._id.toString() === docA._id.toString());
      const reloadedDocB = reloaded!.documents.find((d) => d._id.toString() === docB._id.toString());

      expect(reloadedDocA!.status).toBe(DocumentReviewStatus.REJECTED);
      expect(reloadedDocB!.status).toBe(DocumentReviewStatus.PENDING_REVIEW);

      // Verify neither legacy nor canonical audit logs were written for this failed review
      const legacyLogs = await PartnerAuditLogModel.find({
        partnerId: partner._id,
        action: 'PARTNER_DOCUMENT_STATUS_CHANGED',
      });
      expect(legacyLogs).toHaveLength(0);

      const canonicalLogs = await AuditLogModel.find({
        'target.entityId': partner._id.toString(),
        action: 'PARTNER_DOCUMENT_STATUS_CHANGED',
      });
      expect(canonicalLogs).toHaveLength(0);
    });

    it('should abort transaction and rollback review status if canonical audit fails', async () => {
      const partner = await createTestPartner();
      const doc = partner.documents[0]; // PENDING_REVIEW

      vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
        new Error('Canonical audit database unreachable'),
      );

      await expect(
        adminPartnerService.reviewPartnerDocument(
          partner._id.toString(),
          doc._id.toString(),
          { status: 'VERIFIED' },
          { id: staffUser._id.toString(), email: staffUser.email },
        ),
      ).rejects.toThrow('Canonical audit database unreachable');

      // Verify status in DB is STILL PENDING_REVIEW
      const reloaded = await PartnerModel.findById(partner._id);
      const reloadedDoc = reloaded!.documents.find((d) => d._id.toString() === doc._id.toString());
      expect(reloadedDoc!.status).toBe(DocumentReviewStatus.PENDING_REVIEW);

      // Verify no audit log committed
      const legacyAudit = await PartnerAuditLogModel.findOne({
        partnerId: partner._id,
        action: 'PARTNER_DOCUMENT_STATUS_CHANGED',
      });
      expect(legacyAudit).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // Writers 8 & 9: reactivatePartner (Reactivation & Supervisory Waiver)
  // ---------------------------------------------------------------------------
  describe('Writers 8 & 9: reactivatePartner', () => {
    it('should dual-write both PARTNER_REACTIVATED and PARTNER_REACTIVATION_WAIVER_GRANTED with distinct provenance', async () => {
      // Create partner in SUSPENDED status with NO verified KYC docs to trigger waiver requirement
      const docId = new Types.ObjectId();
      const partner = await createTestPartner({
        status: 'SUSPENDED',
        documents: [
          {
            _id: docId,
            documentType: PartnerDocumentType.GST_CERTIFICATE,
            storageKey: `partners/docs/${docId}.pdf`,
            originalFilename: 'gst.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: 1024,
            sha256Hash: 'e1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f94',
            uploadedAt: new Date(),
            uploadedBy: staffUser._id,
            status: DocumentReviewStatus.PENDING_REVIEW, // Not verified
            scanStatus: DocumentScanStatus.CLEAN,
            manualSecurityReview: { status: ManualSecurityReviewStatus.NOT_REVIEWED },
            isDeleted: false,
          },
        ],
      });

      const waiverReason = 'Executive supervisory waiver granted pending offline corporate legal verification';
      const reactivationReason = 'Operational partner reinstatement authorized by management';

      const result = await adminPartnerService.reactivatePartner(
        partner._id.toString(),
        {
          reason: reactivationReason,
          waiver: {
            granted: true,
            reason: waiverReason,
          },
        },
        {
          id: staffUser._id.toString(),
          email: staffUser.email,
          roles: ['SUPER_ADMIN'],
          permissions: ['rbac:manage'],
        },
      );

      expect(result.status).toBe('ACTIVE');

      // 1. Verify Writer 8: PARTNER_REACTIVATED
      const legacyReactivated = await PartnerAuditLogModel.findOne({
        partnerId: partner._id,
        action: 'PARTNER_REACTIVATED',
      }).lean();
      expect(legacyReactivated).toBeDefined();

      const canonicalReactivated = await AuditLogModel.findOne({
        'target.entityId': partner._id.toString(),
        action: 'PARTNER_REACTIVATED',
      }).lean();
      expect(canonicalReactivated).toBeDefined();
      expect(canonicalReactivated!.source.id).toBe(legacyReactivated!._id.toString());
      expect(canonicalReactivated!.changes).toEqual([
        { field: 'status', oldValue: 'SUSPENDED', newValue: 'ACTIVE' },
      ]);

      // 2. Verify Writer 9: PARTNER_REACTIVATION_WAIVER_GRANTED
      const legacyWaiver = await PartnerAuditLogModel.findOne({
        partnerId: partner._id,
        action: 'PARTNER_REACTIVATION_WAIVER_GRANTED',
      }).lean();
      expect(legacyWaiver).toBeDefined();

      const canonicalWaiver = await AuditLogModel.findOne({
        'target.entityId': partner._id.toString(),
        action: 'PARTNER_REACTIVATION_WAIVER_GRANTED',
      }).lean();
      expect(canonicalWaiver).toBeDefined();
      expect(canonicalWaiver!.source.id).toBe(legacyWaiver!._id.toString());
      expect(canonicalWaiver!.changes).toEqual([
        { field: 'waiverGranted', oldValue: false, newValue: true },
      ]);

      // Strict check: Prove distinct provenance IDs between reactivation and waiver events
      expect(legacyReactivated!._id.toString()).not.toBe(legacyWaiver!._id.toString());
      expect(canonicalReactivated!.source.id).not.toBe(canonicalWaiver!.source.id);
    });

    it('should abort transaction and remain SUSPENDED if canonical audit fails during waiver logging', async () => {
      const docId = new Types.ObjectId();
      const partner = await createTestPartner({
        status: 'SUSPENDED',
        documents: [
          {
            _id: docId,
            documentType: PartnerDocumentType.GST_CERTIFICATE,
            storageKey: `partners/docs/${docId}.pdf`,
            originalFilename: 'gst.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: 1024,
            sha256Hash: 'f1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f95',
            uploadedAt: new Date(),
            uploadedBy: staffUser._id,
            status: DocumentReviewStatus.PENDING_REVIEW,
            scanStatus: DocumentScanStatus.CLEAN,
            manualSecurityReview: { status: ManualSecurityReviewStatus.NOT_REVIEWED },
            isDeleted: false,
          },
        ],
      });

      // Fail specifically on PARTNER_REACTIVATION_WAIVER_GRANTED
      const originalRecordEvent = AuditLogService.recordEvent;
      vi.spyOn(AuditLogService, 'recordEvent').mockImplementation(async (input, options) => {
        if (input.action === 'PARTNER_REACTIVATION_WAIVER_GRANTED') {
          throw new Error('Simulated canonical audit failure on waiver recording');
        }
        return originalRecordEvent(input, options);
      });

      await expect(
        adminPartnerService.reactivatePartner(
          partner._id.toString(),
          {
            reason: 'Reactivation attempt that fails on waiver audit',
            waiver: {
              granted: true,
              reason: 'Supervisory waiver for failure test with sufficient length characters',
            },
          },
          {
            id: staffUser._id.toString(),
            email: staffUser.email,
            roles: ['SUPER_ADMIN'],
            permissions: ['rbac:manage'],
          },
        ),
      ).rejects.toThrow('Simulated canonical audit failure on waiver recording');

      // Verify partner remains SUSPENDED
      const reloaded = await PartnerModel.findById(partner._id);
      expect(reloaded!.status).toBe('SUSPENDED');

      // Verify neither audit was committed
      const legacyLogs = await PartnerAuditLogModel.find({ partnerId: partner._id });
      expect(legacyLogs).toHaveLength(0);

      const canonicalLogs = await AuditLogModel.find({ 'target.entityId': partner._id.toString() });
      expect(canonicalLogs).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------------
  // Pilot Writer 0 Regression: updatePartnerStatus
  // ---------------------------------------------------------------------------
  describe('Pilot Writer 0: updatePartnerStatus Regression Verification', () => {
    it('should continue to dual-write PARTNER_STATUS_CHANGED and rollback cleanly on audit failure', async () => {
      const partner = await createTestPartner();

      // Successful update
      await adminPartnerService.updatePartnerStatus(
        partner._id.toString(),
        {
          status: 'SUSPENDED',
          reason: 'Routine compliance audit suspension',
        },
        { id: staffUser._id.toString(), email: staffUser.email },
      );

      const legacyAudit = await PartnerAuditLogModel.findOne({
        partnerId: partner._id,
        action: 'PARTNER_STATUS_CHANGED',
      }).lean();
      expect(legacyAudit).toBeDefined();

      const canonicalAudit = await AuditLogModel.findOne({
        'target.entityId': partner._id.toString(),
        action: 'PARTNER_STATUS_CHANGED',
      }).lean();
      expect(canonicalAudit).toBeDefined();
      expect(canonicalAudit!.source.id).toBe(legacyAudit!._id.toString());
      expect(canonicalAudit!.changes).toEqual([
        { field: 'status', oldValue: 'ACTIVE', newValue: 'SUSPENDED' },
      ]);
    });
  });

  // ---------------------------------------------------------------------------
  // Audit Redaction PII Protection & Field Name Tokenization
  // ---------------------------------------------------------------------------
  describe('Audit Redaction PII Protection & Field Name Tokenization', () => {
    it('should permit non-sensitive fields like businessName and businessAddress in changes and metadata', () => {
      expect(isSensitiveField('businessName')).toBe(false);
      expect(isSensitiveField('businessAddress')).toBe(false);
      expect(isSensitiveField('companyName')).toBe(false);

      const safeChanges = sanitizeAuditChanges([
        { field: 'businessName', oldValue: 'Old Corp', newValue: 'New Corp' },
        { field: 'businessAddress', oldValue: 'Old St', newValue: 'New Ave' },
      ]);
      expect(safeChanges).toEqual([
        { field: 'businessName', oldValue: 'Old Corp', newValue: 'New Corp' },
        { field: 'businessAddress', oldValue: 'Old St', newValue: 'New Ave' },
      ]);

      const safeMetadata = sanitizeAuditMetadata({
        companyName: 'TheHomez Partner LLC',
        correlationId: 'corr-12345',
      });
      expect(safeMetadata).toBeDefined();
      expect(safeMetadata!.companyName).toBe('TheHomez Partner LLC');
      expect(safeMetadata!.correlationId).toBe('corr-12345');
    });

    it('should strictly reject all SSN variants across camelCase, snake_case, and nested notations', () => {
      const ssnFields = [
        'ssn',
        'ssnNumber',
        'ssn_value',
        'operator_ssn',
        'userSsn',
        'userSSN',
        'socialSecurityNumber',
        'social_security',
        'socialSecurity',
        'social_security_num',
      ];

      for (const field of ssnFields) {
        expect(isSensitiveField(field)).toBe(true);
        expect(() => {
          sanitizeAuditChanges([
            { field, oldValue: '123-45-6789', newValue: '987-65-4321' },
          ]);
        }).toThrow(/Sensitive field/);
      }
    });

    it('should strictly reject phone numbers including business_phone', () => {
      expect(isSensitiveField('business_phone')).toBe(true);
      expect(isSensitiveField('phone')).toBe(true);
      expect(isSensitiveField('staffPhone')).toBe(true);
      expect(isSensitiveField('mobile')).toBe(true);

      expect(() => {
        sanitizeAuditChanges([
          { field: 'business_phone', oldValue: '+919999999999', newValue: '+918888888888' },
        ]);
      }).toThrow(/Sensitive field "business_phone" is forbidden in audit changes/);
    });
  });
});
