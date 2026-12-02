import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import mongoose, { Types } from 'mongoose';
import type { Application } from 'express';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/database.js';
import { PartnerApplicationModel } from '../src/models/partner-application.model.js';
import { PartnerModel } from '../src/models/partner.model.js';
import { UserModel, type IUserDocument } from '../src/models/user.model.js';
import { ServiceAreaModel, type IServiceAreaDocument } from '../src/models/service-area.model.js';
import { PartnerAuditLogModel } from '../src/models/partner-audit-log.model.js';
import { RoleModel } from '../src/models/role.model.js';
import { AuditLogModel } from '../src/models/audit-log.model.js';
import { AuditLogService } from '../src/services/audit/audit-log.service.js';
import { partnerApplicationService } from '../src/services/partner-application/partner-application.service.js';
import { TokenService } from '../src/services/token/token.service.js';
import { TestFixtureRegistry } from './setup.js';
import { DeliveryMode, PermissionCode, UserStatus, UserType } from '@thehomez/shared-types';

describe('AUD-4B Slice 5: Partner Applications Canonical Audit Dual-Write Integration Tests', () => {
  let app: Application;
  let tokenService: TokenService;
  let staffUser: IUserDocument;
  let staffToken: string;
  let serviceArea: IServiceAreaDocument;

  const createdRoleIds: Types.ObjectId[] = [];
  const createdUserIds: Types.ObjectId[] = [];
  const createdPartnerIds: Types.ObjectId[] = [];
  const createdAppIds: Types.ObjectId[] = [];

  const runSeed = `${Date.now().toString(36).slice(-4)}${Math.floor(10 + Math.random() * 90)}`;
  const roleTag = runSeed.toUpperCase();
  const phonePrefix = `+916${Math.floor(10000 + Math.random() * 89999)}`;
  let seq = 100;
  const uniquePhone = () => `${phonePrefix}${String(++seq).padStart(4, '0')}`;
  const uniqueCode = (base: string) => `${base.slice(0, 20)}-${roleTag}-${++seq}`;
  let pinCounter = 610000 + Math.floor(Math.random() * 80000);
  const uniquePin = () => String(++pinCounter);

  const buildApplicationPayload = (overrides?: Record<string, unknown>) => {
    const idx = ++seq;
    return {
      businessName: `AUD4B Test Partner ${roleTag}-${idx}`,
      legalName: `AUD4B Legal Entity ${roleTag}-${idx} Pvt Ltd`,
      phone: uniquePhone(),
      email: `applicant-${runSeed}-${idx}@thehomez-test.in`,
      deliveryMode: DeliveryMode.PARTNER_MANAGED,
      serviceAreaIds: [serviceArea._id.toString()],
      initialUser: {
        contactName: `Contact ${idx}`,
        phone: uniquePhone(),
        email: `contact-${runSeed}-${idx}@thehomez-test.in`,
      },
      ...overrides,
    };
  };

  beforeAll(async () => {
    await connectDatabase(undefined, { serverSelectionTimeoutMS: 30000 });
    app = createApp();
    tokenService = new TokenService();

    PartnerApplicationModel.schema.post('save', function (doc: any) {
      if (doc && doc._id) createdAppIds.push(doc._id);
    });
    PartnerModel.schema.post('save', function (doc: any) {
      if (doc && doc._id) createdPartnerIds.push(doc._id);
    });
    UserModel.schema.post('save', function (doc: any) {
      if (doc && doc._id) createdUserIds.push(doc._id);
    });

    const role = await RoleModel.create({
      code: `AUD4B_PA_ADMIN_${roleTag}`,
      name: 'AUD-4B Partner Application Admin',
      userType: UserType.STAFF,
      isSystemManaged: false,
      permissions: [
        PermissionCode.PARTNER_ONBOARD,
        PermissionCode.PARTNER_READ,
        PermissionCode.PARTNER_VERIFY,
      ],
    });
    createdRoleIds.push(role._id);

    staffUser = await UserModel.create({
      phone: uniquePhone(),
      email: `aud4b-staff-${runSeed}@thehomez.in`,
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: [role.code],
    });
    staffToken = tokenService.signAccessToken(staffUser, 'session-aud4b-staff');

    serviceArea = await ServiceAreaModel.create({
      code: uniqueCode('AUD4B-SA'),
      name: `AUD4B Hub ${roleTag}`,
      city: 'Bengaluru',
      state: 'Karnataka',
      pincodes: [uniquePin()],
      isActive: true,
    });
  });

  afterAll(async () => {
    const regAppIds = TestFixtureRegistry.getInstance().getRegisteredIds('PartnerApplication');
    const allAppIds = [...createdAppIds, ...regAppIds];
    if (allAppIds.length > 0) {
      await PartnerApplicationModel.deleteMany({ _id: { $in: allAppIds } });
    }

    const regPartnerIds = TestFixtureRegistry.getInstance().getRegisteredIds('Partner');
    const allPartnerIds = [...createdPartnerIds, ...regPartnerIds];
    if (allPartnerIds.length > 0) {
      await PartnerModel.deleteMany({ _id: { $in: allPartnerIds } });
    }

    const saIds = TestFixtureRegistry.getInstance().getRegisteredIds('ServiceArea');
    if (saIds.length > 0) {
      await ServiceAreaModel.deleteMany({ _id: { $in: saIds } });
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
      _id: 'session-aud4b-staff',
      userId: staffUser._id,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 86400000),
      lastActivityAt: new Date(),
    } as any);
  });

  it('1. APPLICATION_SUBMITTED: dual-writes canonical event with provenance, timestamp, actor, and redaction', async () => {
    const payload = buildApplicationPayload({
      metadata: {
        pan: 'ABCDE1234F',
        bankAccount: '123456789012',
        password: 'super-secret-password',
        token: 'leak-token',
        gstin: '29ABCDE1234F1Z5',
      },
    });

    const res = await request(app)
      .post('/api/v1/admin/partner-applications')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(payload);

    expect(res.status).toBe(201);
    const appId = res.body.data.id;

    const appDoc = await PartnerApplicationModel.findById(appId).lean();
    expect(appDoc).toBeTruthy();
    expect(appDoc!.auditHistory).toHaveLength(1);
    const legacyEntry = appDoc!.auditHistory[0] as any;
    expect(legacyEntry._id).toBeDefined();

    const canonical = await AuditLogModel.findOne({
      'target.entityType': 'PARTNER_APPLICATION',
      'target.entityId': appId,
      action: 'APPLICATION_SUBMITTED',
    }).lean();

    expect(canonical).toBeTruthy();
    expect(canonical!.actor.id).toBe(staffUser._id.toString());
    expect(canonical!.actor.type).toBe('STAFF');
    expect(canonical!.actor.email).toBe(staffUser.email);
    expect(canonical!.target.label).toBe(payload.businessName);
    expect(canonical!.source).toEqual({
      collection: 'partner_applications.auditHistory',
      id: legacyEntry._id.toString(),
    });
    expect(new Date(canonical!.timestamp).getTime()).toBe(new Date(legacyEntry.timestamp).getTime());
    expect(canonical!.changes).toEqual([
      { field: 'status', oldValue: null, newValue: 'SUBMITTED' },
    ]);

    // Verify redaction: no phone numbers, applicant email, or sensitive metadata leaked
    const serialized = JSON.stringify(canonical);
    expect(serialized).not.toContain(payload.phone);
    expect(serialized).not.toContain(payload.email);
    expect(serialized).not.toContain(payload.initialUser.phone);
    expect(serialized).not.toContain(payload.initialUser.email);
    expect(serialized).not.toContain(staffUser.phone);
    expect(serialized).not.toContain('ABCDE1234F');
    expect(serialized).not.toContain('123456789012');
    expect(serialized).not.toContain('super-secret-password');
    expect(serialized).not.toContain('leak-token');
  });

  it('2. APPLICATION_SUBMITTED: rolls back application and legacy audit when canonical audit write fails', async () => {
    const payload = buildApplicationPayload();
    vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
      new Error('Canonical audit store unavailable'),
    );

    const res = await request(app)
      .post('/api/v1/admin/partner-applications')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(payload);

    expect(res.status).toBe(500);

    const persisted = await PartnerApplicationModel.findOne({ phone: payload.phone }).lean();
    expect(persisted).toBeNull();
  });

  it('3. APPLICATION_STATUS_CHANGED (review): maps APPLICATION_UNDER_REVIEW with exact provenance and rolls back on failure', async () => {
    const createRes = await request(app)
      .post('/api/v1/admin/partner-applications')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(buildApplicationPayload());
    expect(createRes.status).toBe(201);
    const appId = createRes.body.data.id;

    // Failure rollback check first
    vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
      new Error('Canonical audit store offline'),
    );
    const failRes = await request(app)
      .post(`/api/v1/admin/partner-applications/${appId}/review`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(failRes.status).toBe(500);

    const afterFail = await PartnerApplicationModel.findById(appId).lean();
    expect(afterFail!.status).toBe('SUBMITTED');
    expect(afterFail!.auditHistory).toHaveLength(1);

    // Success path
    vi.restoreAllMocks();
    vi.spyOn(TokenService.prototype, 'validateAdminSession').mockResolvedValue({
      _id: 'session-aud4b-staff',
      userId: staffUser._id,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 86400000),
      lastActivityAt: new Date(),
    } as any);

    const reviewRes = await request(app)
      .post(`/api/v1/admin/partner-applications/${appId}/review`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(reviewRes.status).toBe(200);

    const appDoc = await PartnerApplicationModel.findById(appId).lean();
    expect(appDoc!.status).toBe('UNDER_REVIEW');
    expect(appDoc!.auditHistory).toHaveLength(2);
    const reviewEntry = appDoc!.auditHistory[1] as any;
    expect(reviewEntry.action).toBe('APPLICATION_UNDER_REVIEW');

    const canonical = await AuditLogModel.findOne({
      'target.entityType': 'PARTNER_APPLICATION',
      'target.entityId': appId,
      action: 'APPLICATION_STATUS_CHANGED',
    }).lean();

    expect(canonical).toBeTruthy();
    expect(canonical!.actor.id).toBe(staffUser._id.toString());
    expect(canonical!.actor.type).toBe('STAFF');
    expect(canonical!.actor.email).toBe(staffUser.email);
    expect(canonical!.source).toEqual({
      collection: 'partner_applications.auditHistory',
      id: reviewEntry._id.toString(),
    });
    expect(new Date(canonical!.timestamp).getTime()).toBe(new Date(reviewEntry.timestamp).getTime());
    expect(canonical!.changes).toEqual([
      { field: 'status', oldValue: 'SUBMITTED', newValue: 'UNDER_REVIEW' },
      { field: 'assignedStaffUserId', oldValue: null, newValue: staffUser._id.toString() },
    ]);
  });

  it('4. APPLICATION_REJECTED: dual-writes with provenance and rolls back on canonical failure', async () => {
    const createRes = await request(app)
      .post('/api/v1/admin/partner-applications')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(buildApplicationPayload());
    expect(createRes.status).toBe(201);
    const appId = createRes.body.data.id;

    await request(app)
      .post(`/api/v1/admin/partner-applications/${appId}/review`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);

    // Failure rollback
    vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
      new Error('Canonical audit store failure'),
    );
    const failRes = await request(app)
      .post(`/api/v1/admin/partner-applications/${appId}/reject`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        refusalReasonCode: 'INVALID_KYC_DOCS',
        reason: 'Submitted KYC documents failed verification check',
      });
    expect(failRes.status).toBe(500);

    const afterFail = await PartnerApplicationModel.findById(appId).lean();
    expect(afterFail!.status).toBe('UNDER_REVIEW');
    expect(afterFail!.auditHistory).toHaveLength(2);

    // Success path
    vi.restoreAllMocks();
    vi.spyOn(TokenService.prototype, 'validateAdminSession').mockResolvedValue({
      _id: 'session-aud4b-staff',
      userId: staffUser._id,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 86400000),
      lastActivityAt: new Date(),
    } as any);

    const rejectRes = await request(app)
      .post(`/api/v1/admin/partner-applications/${appId}/reject`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        refusalReasonCode: 'INVALID_KYC_DOCS',
        reason: 'Submitted KYC documents failed verification check',
      });
    expect(rejectRes.status).toBe(200);

    const appDoc = await PartnerApplicationModel.findById(appId).lean();
    const rejectEntry = appDoc!.auditHistory[2] as any;

    const canonical = await AuditLogModel.findOne({
      'target.entityType': 'PARTNER_APPLICATION',
      'target.entityId': appId,
      action: 'APPLICATION_REJECTED',
    }).lean();

    expect(canonical).toBeTruthy();
    expect(canonical!.source).toEqual({
      collection: 'partner_applications.auditHistory',
      id: rejectEntry._id.toString(),
    });
    expect(new Date(canonical!.timestamp).getTime()).toBe(new Date(rejectEntry.timestamp).getTime());
    expect(canonical!.changes).toEqual([
      { field: 'status', oldValue: 'UNDER_REVIEW', newValue: 'REJECTED' },
      { field: 'refusalReasonCode', oldValue: null, newValue: 'INVALID_KYC_DOCS' },
    ]);
  });

  it('5. APPLICATION_WITHDRAWN: dual-writes with provenance and rolls back on canonical failure', async () => {
    const createRes = await request(app)
      .post('/api/v1/admin/partner-applications')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(buildApplicationPayload());
    expect(createRes.status).toBe(201);
    const appId = createRes.body.data.id;

    // Failure rollback
    vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
      new Error('Canonical audit store failure'),
    );
    const failRes = await request(app)
      .post(`/api/v1/admin/partner-applications/${appId}/withdraw`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        reason: 'Applicant requested withdrawal prior to review',
      });
    expect(failRes.status).toBe(500);

    const afterFail = await PartnerApplicationModel.findById(appId).lean();
    expect(afterFail!.status).toBe('SUBMITTED');
    expect(afterFail!.auditHistory).toHaveLength(1);

    // Success path
    vi.restoreAllMocks();
    vi.spyOn(TokenService.prototype, 'validateAdminSession').mockResolvedValue({
      _id: 'session-aud4b-staff',
      userId: staffUser._id,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 86400000),
      lastActivityAt: new Date(),
    } as any);

    const withdrawRes = await request(app)
      .post(`/api/v1/admin/partner-applications/${appId}/withdraw`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        reason: 'Applicant requested withdrawal prior to review',
      });
    expect(withdrawRes.status).toBe(200);

    const appDoc = await PartnerApplicationModel.findById(appId).lean();
    const withdrawEntry = appDoc!.auditHistory[1] as any;

    const canonical = await AuditLogModel.findOne({
      'target.entityType': 'PARTNER_APPLICATION',
      'target.entityId': appId,
      action: 'APPLICATION_WITHDRAWN',
    }).lean();

    expect(canonical).toBeTruthy();
    expect(canonical!.source).toEqual({
      collection: 'partner_applications.auditHistory',
      id: withdrawEntry._id.toString(),
    });
    expect(new Date(canonical!.timestamp).getTime()).toBe(new Date(withdrawEntry.timestamp).getTime());
    expect(canonical!.changes).toEqual([
      { field: 'status', oldValue: 'SUBMITTED', newValue: 'WITHDRAWN' },
    ]);
  });

  it('6. APPLICATION_APPROVED: dual-writes application + partner canonical events and rolls back all entities on failure', async () => {
    const payload = buildApplicationPayload();
    const createRes = await request(app)
      .post('/api/v1/admin/partner-applications')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(payload);
    expect(createRes.status).toBe(201);
    const appId = createRes.body.data.id;

    // Fail on the 2nd AuditLogService.recordEvent call (APPLICATION_APPROVED) after PARTNER_STATUS_CHANGED
    const origRecordEvent = AuditLogService.recordEvent.bind(AuditLogService);
    let callCount = 0;
    vi.spyOn(AuditLogService, 'recordEvent').mockImplementation(async (input, options) => {
      callCount++;
      if (callCount === 2) {
        throw new Error('Simulated canonical failure on APPLICATION_APPROVED');
      }
      return origRecordEvent(input, options);
    });

    const failApproveRes = await request(app)
      .post(`/api/v1/admin/partner-applications/${appId}/approve`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        reason: 'All verification checks passed cleanly',
        checklist: {
          identityVerified: true,
          serviceAreaConfirmed: true,
          complianceConfirmed: true,
        },
      });
    expect(failApproveRes.status).toBe(500);

    // Verify full rollback: app still SUBMITTED, no Partner, no User, no PARTNER_STATUS_CHANGED audit
    const rolledBackApp = await PartnerApplicationModel.findById(appId).lean();
    expect(rolledBackApp!.status).toBe('SUBMITTED');
    expect(rolledBackApp!.partnerId).toBeUndefined();
    expect(rolledBackApp!.auditHistory).toHaveLength(1);
    expect(await PartnerModel.findOne({ phone: payload.phone }).lean()).toBeNull();
    expect(await UserModel.findOne({ phone: payload.initialUser.phone }).lean()).toBeNull();

    // Now succeed
    vi.restoreAllMocks();
    vi.spyOn(TokenService.prototype, 'validateAdminSession').mockResolvedValue({
      _id: 'session-aud4b-staff',
      userId: staffUser._id,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 86400000),
      lastActivityAt: new Date(),
    } as any);

    const approveRes = await request(app)
      .post(`/api/v1/admin/partner-applications/${appId}/approve`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        reason: 'All verification checks passed cleanly',
        checklist: {
          identityVerified: true,
          serviceAreaConfirmed: true,
          complianceConfirmed: true,
        },
      });
    expect(approveRes.status).toBe(200);
    const partnerId = approveRes.body.data.partner.id;

    const approvedApp = await PartnerApplicationModel.findById(appId).lean();
    const approveEntry = approvedApp!.auditHistory[1] as any;

    const appCanonical = await AuditLogModel.findOne({
      'target.entityType': 'PARTNER_APPLICATION',
      'target.entityId': appId,
      action: 'APPLICATION_APPROVED',
    }).lean();

    expect(appCanonical).toBeTruthy();
    expect(appCanonical!.actor.id).toBe(staffUser._id.toString());
    expect(appCanonical!.actor.type).toBe('STAFF');
    expect(appCanonical!.actor.email).toBe(staffUser.email);
    expect(appCanonical!.source).toEqual({
      collection: 'partner_applications.auditHistory',
      id: approveEntry._id.toString(),
    });
    expect(new Date(appCanonical!.timestamp).getTime()).toBe(new Date(approveEntry.timestamp).getTime());
    expect(appCanonical!.changes).toEqual([
      { field: 'status', oldValue: 'SUBMITTED', newValue: 'APPROVED' },
      { field: 'partnerId', oldValue: null, newValue: partnerId },
    ]);

    // Verify checklist and PII are absent from APPLICATION_APPROVED canonical log
    const serialized = JSON.stringify(appCanonical);
    expect(serialized).not.toContain('identityVerified');
    expect(serialized).not.toContain(staffUser.phone);
    expect(serialized).not.toContain(payload.phone);

    // Verify existing PARTNER_STATUS_CHANGED event remains intact
    const legacyPartnerAudit = await PartnerAuditLogModel.findOne({ partnerId }).lean();
    expect(legacyPartnerAudit).toBeTruthy();
    const partnerCanonical = await AuditLogModel.findOne({
      'target.entityType': 'PARTNER',
      'target.entityId': partnerId,
      action: 'PARTNER_STATUS_CHANGED',
    }).lean();
    expect(partnerCanonical).toBeTruthy();
    expect(partnerCanonical!.source).toEqual({
      collection: 'partner_audit_logs',
      id: legacyPartnerAudit!._id.toString(),
    });
  });

  it('7. Concurrent transitions & duplicate approval: emits canonical event only for the winning transition', async () => {
    const payload = buildApplicationPayload();
    const createRes = await request(app)
      .post('/api/v1/admin/partner-applications')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(payload);
    expect(createRes.status).toBe(201);
    const appId = createRes.body.data.id;

    // Concurrent approve requests
    const approveBody = {
      reason: 'Concurrent approval serialization test',
      checklist: {
        identityVerified: true,
        serviceAreaConfirmed: true,
        complianceConfirmed: true,
      },
    };
    const [res1, res2] = await Promise.all([
      request(app)
        .post(`/api/v1/admin/partner-applications/${appId}/approve`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send(approveBody),
      request(app)
        .post(`/api/v1/admin/partner-applications/${appId}/approve`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send(approveBody),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses[0]).toBe(200);
    expect(statuses[1]).toBeGreaterThanOrEqual(400);

    // Duplicate approval after already approved
    const dupRes = await request(app)
      .post(`/api/v1/admin/partner-applications/${appId}/approve`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send(approveBody);
    expect(dupRes.status).toBe(400);

    const approvalEvents = await AuditLogModel.find({
      'target.entityType': 'PARTNER_APPLICATION',
      'target.entityId': appId,
      action: 'APPLICATION_APPROVED',
    }).lean();
    expect(approvalEvents).toHaveLength(1);
  });

  it('8. Retry & provenance idempotency: transient transaction retry preserves single canonical event', async () => {
    const createRes = await request(app)
      .post('/api/v1/admin/partner-applications')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(buildApplicationPayload());
    expect(createRes.status).toBe(201);
    const appId = createRes.body.data.id;

    // Simulate a TransientTransactionError on the first attempt inside withTransaction
    const origRecordEvent = AuditLogService.recordEvent.bind(AuditLogService);
    let attempts = 0;
    vi.spyOn(AuditLogService, 'recordEvent').mockImplementation(async (input, options) => {
      attempts++;
      if (attempts === 1) {
        const transientErr: any = new Error('Simulated WriteConflict');
        transientErr.code = 112;
        transientErr.errorLabels = ['TransientTransactionError'];
        throw transientErr;
      }
      return origRecordEvent(input, options);
    });

    const reviewed = await partnerApplicationService.reviewApplication(appId, {
      id: staffUser._id.toString(),
      email: staffUser.email,
      phone: staffUser.phone,
    });

    expect(attempts).toBe(2);
    expect(reviewed.status).toBe('UNDER_REVIEW');

    const statusEvents = await AuditLogModel.find({
      'target.entityType': 'PARTNER_APPLICATION',
      'target.entityId': appId,
      action: 'APPLICATION_STATUS_CHANGED',
    }).lean();
    expect(statusEvents).toHaveLength(1);

    // Attempting to insert another canonical log with the exact same provenance fails on uniq_audit_source_provenance
    await expect(
      AuditLogService.recordEvent({
        action: 'APPLICATION_STATUS_CHANGED',
        actor: { id: staffUser._id.toString(), type: 'STAFF', email: staffUser.email },
        target: { entityType: 'PARTNER_APPLICATION', entityId: appId },
        source: statusEvents[0]!.source,
      }),
    ).rejects.toThrow(/E11000|duplicate key/i);
  });
});
