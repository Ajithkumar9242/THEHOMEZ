import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import mongoose, { Types } from 'mongoose';
import type { Application } from 'express';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/database.js';
import { ServiceAreaModel } from '../src/models/service-area.model.js';
import { PartnerModel } from '../src/models/partner.model.js';
import { UserModel, type IUserDocument } from '../src/models/user.model.js';
import { RoleModel } from '../src/models/role.model.js';
import { PartnerAuditLogModel } from '../src/models/partner-audit-log.model.js';
import { AuditLogModel } from '../src/models/audit-log.model.js';
import { AuditLogService } from '../src/services/audit/audit-log.service.js';
import { TokenService } from '../src/services/token/token.service.js';
import { TestFixtureRegistry } from './setup.js';
import { PermissionCode, UserStatus, UserType } from '@thehomez/shared-types';

describe('AUD-5: Service Areas & Partner Assignment Canonical Audit Integration Tests', () => {
  let app: Application;
  let tokenService: TokenService;
  let staffUser: IUserDocument;
  let staffToken: string;

  const createdRoleIds: Types.ObjectId[] = [];
  const createdUserIds: Types.ObjectId[] = [];
  const createdPartnerIds: Types.ObjectId[] = [];

  const runSeed = `${Date.now().toString(36).slice(-4)}${Math.floor(10 + Math.random() * 90)}`;
  const roleTag = runSeed.toUpperCase();
  const phonePrefix = `+916${Math.floor(10000 + Math.random() * 89999)}`;
  let seq = 100;
  const uniquePhone = () => `${phonePrefix}${String(++seq).padStart(4, '0')}`;
  const uniqueCode = (base: string) => `${base.slice(0, 22)}-${roleTag}-${++seq}`;
  let pinCounter = 600000 + Math.floor(Math.random() * 90000);
  const uniquePin = () => String(++pinCounter);

  beforeAll(async () => {
    await connectDatabase();
    app = createApp();
    tokenService = new TokenService();

    const role = await RoleModel.create({
      code: `AUD5_SA_ADMIN_${roleTag}`,
      name: 'AUD-5 Service Area Admin',
      userType: UserType.STAFF,
      isSystemManaged: false,
      permissions: [
        PermissionCode.SERVICE_AREA_READ,
        PermissionCode.SERVICE_AREA_WRITE,
        PermissionCode.PARTNER_READ,
      ],
    });
    createdRoleIds.push(role._id);

    staffUser = await UserModel.create({
      phone: uniquePhone(),
      email: `aud5-staff-${runSeed}@thehomez.in`,
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: [role.code],
    });
    createdUserIds.push(staffUser._id);
    staffToken = tokenService.signAccessToken(staffUser, 'session-aud5-staff');
  });

  afterAll(async () => {
    const saIds = TestFixtureRegistry.getInstance().getRegisteredIds('ServiceArea');
    if (saIds.length > 0) {
      await ServiceAreaModel.deleteMany({ _id: { $in: saIds } });
    }
    if (createdPartnerIds.length > 0) {
      await PartnerModel.deleteMany({ _id: { $in: createdPartnerIds } });
    }
    if (createdUserIds.length > 0) {
      await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    }
    if (createdRoleIds.length > 0) {
      await RoleModel.deleteMany({ _id: { $in: createdRoleIds } });
    }
    await disconnectDatabase();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(TokenService.prototype, 'validateAdminSession').mockResolvedValue({
      _id: 'session-aud5-staff',
      userId: staffUser._id,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 86400000),
      lastActivityAt: new Date(),
    } as any);
  });

  it('SERVICE_AREA_DEACTIVATED: records canonical audit in same transaction and rolls back on audit failure', async () => {
    const area = await ServiceAreaModel.create({
      code: uniqueCode('AUD5-DEACT'),
      name: 'AUD5 Deactivation Hub',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincodes: [uniquePin()],
      isActive: true,
    });

    // 1. Simulate canonical audit failure -> must roll back deactivation
    vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
      new Error('Canonical audit store unavailable'),
    );

    const failRes = await request(app)
      .patch(`/api/v1/service-areas/${area._id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ isActive: false });

    expect(failRes.status).toBe(500);

    const afterFail = await ServiceAreaModel.findById(area._id).lean();
    expect(afterFail!.isActive).toBe(true);
    expect(afterFail!.guardVersion).toBe(0);

    const logsAfterFail = await AuditLogModel.find({
      'target.entityId': area._id.toString(),
      action: 'SERVICE_AREA_DEACTIVATED',
    }).lean();
    expect(logsAfterFail).toHaveLength(0);

    // 2. Normal deactivation -> succeeds and writes canonical audit
    vi.restoreAllMocks();
    vi.spyOn(TokenService.prototype, 'validateAdminSession').mockResolvedValue({
      _id: 'session-aud5-staff',
      userId: staffUser._id,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 86400000),
      lastActivityAt: new Date(),
    } as any);

    const okRes = await request(app)
      .patch(`/api/v1/service-areas/${area._id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ isActive: false });

    expect(okRes.status).toBe(200);
    expect(okRes.body.data.isActive).toBe(false);

    const canonical = await AuditLogModel.findOne({
      'target.entityId': area._id.toString(),
      action: 'SERVICE_AREA_DEACTIVATED',
    }).lean();

    expect(canonical).toBeTruthy();
    expect(canonical!.actor.id).toBe(staffUser._id.toString());
    expect(canonical!.actor.type).toBe('STAFF');
    expect(canonical!.target.entityType).toBe('SERVICE_AREA');
    expect(canonical!.changes).toEqual([
      { field: 'isActive', oldValue: true, newValue: false },
    ]);
  });

  it('SERVICE_AREA_ACTIVATED: records canonical audit in same transaction and rolls back on audit failure', async () => {
    const area = await ServiceAreaModel.create({
      code: uniqueCode('AUD5-ACT'),
      name: 'AUD5 Activation Hub',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincodes: [uniquePin()],
      isActive: false,
    });

    // 1. Simulate canonical audit failure -> must roll back activation
    vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
      new Error('Canonical audit store unavailable'),
    );

    const failRes = await request(app)
      .patch(`/api/v1/service-areas/${area._id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ isActive: true });

    expect(failRes.status).toBe(500);

    const afterFail = await ServiceAreaModel.findById(area._id).lean();
    expect(afterFail!.isActive).toBe(false);

    const logsAfterFail = await AuditLogModel.find({
      'target.entityId': area._id.toString(),
      action: 'SERVICE_AREA_ACTIVATED',
    }).lean();
    expect(logsAfterFail).toHaveLength(0);

    // 2. Normal activation -> succeeds and writes canonical audit
    vi.restoreAllMocks();
    vi.spyOn(TokenService.prototype, 'validateAdminSession').mockResolvedValue({
      _id: 'session-aud5-staff',
      userId: staffUser._id,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 86400000),
      lastActivityAt: new Date(),
    } as any);

    const okRes = await request(app)
      .patch(`/api/v1/service-areas/${area._id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ isActive: true });

    expect(okRes.status).toBe(200);
    expect(okRes.body.data.isActive).toBe(true);

    const canonical = await AuditLogModel.findOne({
      'target.entityId': area._id.toString(),
      action: 'SERVICE_AREA_ACTIVATED',
    }).lean();

    expect(canonical).toBeTruthy();
    expect(canonical!.actor.id).toBe(staffUser._id.toString());
    expect(canonical!.actor.type).toBe('STAFF');
    expect(canonical!.target.entityType).toBe('SERVICE_AREA');
    expect(canonical!.changes).toEqual([
      { field: 'isActive', oldValue: false, newValue: true },
    ]);
  });

  it('Non-lifecycle edit does not emit SERVICE_AREA_ACTIVATED or SERVICE_AREA_DEACTIVATED', async () => {
    const area = await ServiceAreaModel.create({
      code: uniqueCode('AUD5-EDIT'),
      name: 'Original Name',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincodes: [uniquePin()],
      isActive: true,
    });

    const res = await request(app)
      .patch(`/api/v1/service-areas/${area._id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ name: 'Updated Name' });

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Updated Name');

    const logs = await AuditLogModel.find({
      'target.entityId': area._id.toString(),
      action: { $in: ['SERVICE_AREA_ACTIVATED', 'SERVICE_AREA_DEACTIVATED'] },
    }).lean();
    expect(logs).toHaveLength(0);
  });

  it('PARTNER_SERVICE_AREAS_ASSIGNED: dual-writes with provenance and rolls back partner + legacy audit on canonical failure', async () => {
    const sa1 = await ServiceAreaModel.create({
      code: uniqueCode('AUD5-PA-1'),
      name: 'Hub 1',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincodes: [uniquePin()],
      isActive: true,
    });
    const sa2 = await ServiceAreaModel.create({
      code: uniqueCode('AUD5-PA-2'),
      name: 'Hub 2',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincodes: [uniquePin()],
      isActive: true,
    });

    const partner = await PartnerModel.create({
      businessName: `AUD5 Partner ${runSeed}`,
      legalName: 'AUD5 Partner Legal',
      phone: uniquePhone(),
      status: 'ACTIVE',
      serviceAreaIds: [sa1._id],
      coverageVersion: 0,
    });
    createdPartnerIds.push(partner._id);

    // 1. Canonical audit failure -> rolls back PartnerModel AND PartnerAuditLogModel
    vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
      new Error('Canonical audit store offline'),
    );

    const failRes = await request(app)
      .put(`/api/v1/admin/partners/${partner._id}/service-areas`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ serviceAreaIds: [sa1._id.toString(), sa2._id.toString()] });

    expect(failRes.status).toBe(500);

    const partnerAfterFail = await PartnerModel.findById(partner._id).lean();
    expect(partnerAfterFail!.serviceAreaIds.map((id) => id.toString())).toEqual([
      sa1._id.toString(),
    ]);
    expect(partnerAfterFail!.coverageVersion).toBe(0);

    const legacyAfterFail = await PartnerAuditLogModel.find({
      partnerId: partner._id,
      action: 'PARTNER_SERVICE_AREAS_ASSIGNED',
    }).lean();
    expect(legacyAfterFail).toHaveLength(0);

    const canonicalAfterFail = await AuditLogModel.find({
      'target.entityId': partner._id.toString(),
      action: 'PARTNER_SERVICE_AREAS_ASSIGNED',
    }).lean();
    expect(canonicalAfterFail).toHaveLength(0);

    // 2. Successful assignment -> dual-writes legacy + canonical with exact provenance
    vi.restoreAllMocks();
    vi.spyOn(TokenService.prototype, 'validateAdminSession').mockResolvedValue({
      _id: 'session-aud5-staff',
      userId: staffUser._id,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 86400000),
      lastActivityAt: new Date(),
    } as any);

    const okRes = await request(app)
      .put(`/api/v1/admin/partners/${partner._id}/service-areas`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ serviceAreaIds: [sa1._id.toString(), sa2._id.toString()] });

    expect(okRes.status).toBe(200);
    expect(okRes.body.data.serviceAreaIds).toEqual([sa1._id.toString(), sa2._id.toString()]);

    const legacyLog = await PartnerAuditLogModel.findOne({
      partnerId: partner._id,
      action: 'PARTNER_SERVICE_AREAS_ASSIGNED',
    }).lean();
    expect(legacyLog).toBeTruthy();
    expect(legacyLog!.previousState).toEqual({ serviceAreaIds: [sa1._id.toString()] });
    expect(legacyLog!.newState).toEqual({
      serviceAreaIds: [sa1._id.toString(), sa2._id.toString()],
    });

    const canonicalLog = await AuditLogModel.findOne({
      'target.entityId': partner._id.toString(),
      action: 'PARTNER_SERVICE_AREAS_ASSIGNED',
    }).lean();
    expect(canonicalLog).toBeTruthy();
    expect(canonicalLog!.actor.id).toBe(staffUser._id.toString());
    expect(canonicalLog!.actor.type).toBe('STAFF');
    expect(canonicalLog!.target.entityType).toBe('PARTNER');
    expect(canonicalLog!.source).toEqual({
      collection: 'partner_audit_logs',
      id: legacyLog!._id.toString(),
    });
    expect(canonicalLog!.changes).toEqual([
      {
        field: 'serviceAreaIds',
        oldValue: [sa1._id.toString()],
        newValue: [sa1._id.toString(), sa2._id.toString()],
      },
    ]);
  });
});
