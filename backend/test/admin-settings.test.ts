import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/database.js';
import { AuditLogModel } from '../src/models/audit-log.model.js';
import { RoleModel } from '../src/models/role.model.js';
import { UserModel } from '../src/models/user.model.js';
import { AuditLogService } from '../src/services/audit/audit-log.service.js';
import { TokenService } from '../src/services/token/token.service.js';
import { registerTestFixture } from '../src/database/test-guard.js';
import { cleanupStaffTestSessions, createStaffTestSession } from './helpers/staff-test-session.js';
import { PermissionCode, UserStatus, UserType } from '@thehomez/shared-types';
import type { Application } from 'express';

describe('Platform Settings & Centralized Audit Trail (FR-SET-001..004)', () => {
  let app: Application;
  let tokenService: TokenService;
  let isDbConnected = false;

  let auditReaderToken: string;
  let settingsWriterToken: string;
  let noSettingsStaffToken: string;
  let customerToken: string;

  const createdRoleIds: Types.ObjectId[] = [];
  const createdUserIds: Types.ObjectId[] = [];
  const createdAuditIds: Types.ObjectId[] = [];
  const createdStaffSessionIds: string[] = [];

  const targetEntityA = new Types.ObjectId().toHexString();
  const targetEntityB = new Types.ObjectId().toHexString();
  const actorStaffId = new Types.ObjectId().toHexString();

  beforeAll(async () => {
    await connectDatabase();
    isDbConnected = true;
    tokenService = new TokenService();
    app = createApp();

    const auditRole = await RoleModel.findOneAndUpdate(
      { code: 'SETTINGS_TEST_AUDIT_READER' },
      {
        code: 'SETTINGS_TEST_AUDIT_READER',
        name: 'Settings Test Audit Reader',
        userType: UserType.STAFF,
        isSystemManaged: false,
        permissions: [PermissionCode.AUDIT_READ],
      },
      { upsert: true, new: true },
    );
    const settingsRole = await RoleModel.findOneAndUpdate(
      { code: 'SETTINGS_TEST_WRITER' },
      {
        code: 'SETTINGS_TEST_WRITER',
        name: 'Settings Test Writer',
        userType: UserType.STAFF,
        isSystemManaged: false,
        permissions: [PermissionCode.SETTINGS_WRITE],
      },
      { upsert: true, new: true },
    );
    const basicRole = await RoleModel.findOneAndUpdate(
      { code: 'SETTINGS_TEST_BASIC' },
      {
        code: 'SETTINGS_TEST_BASIC',
        name: 'Settings Test Basic Staff',
        userType: UserType.STAFF,
        isSystemManaged: false,
        permissions: [PermissionCode.CATALOG_READ],
      },
      { upsert: true, new: true },
    );
    const custRole = await RoleModel.findOneAndUpdate(
      { code: 'SETTINGS_TEST_CUSTOMER' },
      {
        code: 'SETTINGS_TEST_CUSTOMER',
        name: 'Settings Test Customer',
        userType: UserType.CUSTOMER,
        isSystemManaged: false,
        permissions: [],
      },
      { upsert: true, new: true },
    );
    if (auditRole) {
      createdRoleIds.push(auditRole._id);
      registerTestFixture('Role', auditRole._id);
    }
    if (settingsRole) {
      createdRoleIds.push(settingsRole._id);
      registerTestFixture('Role', settingsRole._id);
    }
    if (basicRole) {
      createdRoleIds.push(basicRole._id);
      registerTestFixture('Role', basicRole._id);
    }
    if (custRole) {
      createdRoleIds.push(custRole._id);
      registerTestFixture('Role', custRole._id);
    }

    const auditUser = (await UserModel.findOneAndUpdate(
      { phone: '+919666000001' },
      {
        phone: '+919666000001',
        userType: UserType.STAFF,
        status: UserStatus.ACTIVE,
        roles: ['SETTINGS_TEST_AUDIT_READER'],
      },
      { upsert: true, new: true },
    ))!;
    const settingsUser = (await UserModel.findOneAndUpdate(
      { phone: '+919666000002' },
      {
        phone: '+919666000002',
        userType: UserType.STAFF,
        status: UserStatus.ACTIVE,
        roles: ['SETTINGS_TEST_WRITER'],
      },
      { upsert: true, new: true },
    ))!;
    const basicUser = (await UserModel.findOneAndUpdate(
      { phone: '+919666000003' },
      {
        phone: '+919666000003',
        userType: UserType.STAFF,
        status: UserStatus.ACTIVE,
        roles: ['SETTINGS_TEST_BASIC'],
      },
      { upsert: true, new: true },
    ))!;
    const customerUser = (await UserModel.findOneAndUpdate(
      { phone: '+919666000004' },
      {
        phone: '+919666000004',
        userType: UserType.CUSTOMER,
        status: UserStatus.ACTIVE,
        roles: ['SETTINGS_TEST_CUSTOMER'],
      },
      { upsert: true, new: true },
    ))!;

    for (const u of [auditUser, settingsUser, basicUser, customerUser]) {
      createdUserIds.push(u._id);
      registerTestFixture('User', u._id);
    }

    const s1 = await createStaffTestSession(tokenService, auditUser);
    const s2 = await createStaffTestSession(tokenService, settingsUser);
    const s3 = await createStaffTestSession(tokenService, basicUser);
    createdStaffSessionIds.push(s1.sessionId, s2.sessionId, s3.sessionId);
    auditReaderToken = s1.accessToken;
    settingsWriterToken = s2.accessToken;
    noSettingsStaffToken = s3.accessToken;
    customerToken = tokenService.signAccessToken(customerUser);

    const log1 = await AuditLogService.recordEvent({
      action: 'SERVICE_AREA_ACTIVATED',
      actor: { id: actorStaffId, type: 'STAFF', email: 'ops@thehomez.in' },
      target: { entityType: 'SERVICE_AREA', entityId: targetEntityA, label: 'Bengaluru Hub' },
      reason: 'Launch readiness activation',
      timestamp: new Date('2026-11-01T10:00:00.000Z'),
    });
    const log2 = await AuditLogService.recordEvent({
      action: 'PRODUCT_SCHEDULED_PUBLICATION_COMPLETED',
      actor: { id: 'product-scheduler', type: 'SYSTEM' },
      target: { entityType: 'PRODUCT', entityId: targetEntityB, label: 'OPC 53 Cement' },
      changes: [{ field: 'status', oldValue: 'DRAFT', newValue: 'ACTIVE' }],
      timestamp: new Date('2026-11-15T12:00:00.000Z'),
    });
    createdAuditIds.push(log1._id, log2._id);
  });

  afterAll(async () => {
    if (!isDbConnected) return;
    await cleanupStaffTestSessions(createdStaffSessionIds.splice(0));
    if (createdUserIds.length > 0) {
      await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    }
    if (createdRoleIds.length > 0) {
      await RoleModel.deleteMany({ _id: { $in: createdRoleIds } });
    }
    await disconnectDatabase();
  });

  describe('GET /api/v1/admin/settings/overview', () => {
    it('enforces authentication, staffOnlyGuard, and RBAC permissions', async () => {
      expect((await request(app).get('/api/v1/admin/settings/overview')).status).toBe(401);
      expect(
        (
          await request(app)
            .get('/api/v1/admin/settings/overview')
            .set('Authorization', `Bearer ${customerToken}`)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get('/api/v1/admin/settings/overview')
            .set('Authorization', `Bearer ${noSettingsStaffToken}`)
        ).status,
      ).toBe(403);
    });

    it('returns non-secret runtime governance invariants and pending business decisions', async () => {
      const res = await request(app)
        .get('/api/v1/admin/settings/overview')
        .set('Authorization', `Bearer ${settingsWriterToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.runtime.schedulingTimezone).toBe('Asia/Kolkata');
      expect(res.body.data.runtime.maxQuantityPrecision).toBe(3);
      expect(Array.isArray(res.body.data.pendingDecisions)).toBe(true);
      expect(res.body.data.pendingDecisions.length).toBeGreaterThan(0);

      const serialized = JSON.stringify(res.body);
      expect(serialized).not.toContain('mongodb');
      expect(serialized).not.toContain('accessSecret');
      expect(serialized).not.toContain('pepperSecret');
    });
  });

  describe('GET /api/v1/admin/settings/audit-logs', () => {
    it('enforces AUDIT_READ RBAC and rejects customer/unauthorized staff', async () => {
      expect((await request(app).get('/api/v1/admin/settings/audit-logs')).status).toBe(401);
      expect(
        (
          await request(app)
            .get('/api/v1/admin/settings/audit-logs')
            .set('Authorization', `Bearer ${customerToken}`)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get('/api/v1/admin/settings/audit-logs')
            .set('Authorization', `Bearer ${settingsWriterToken}`)
        ).status,
      ).toBe(403);
    });

    it('filters by action, entityType, entityId, actorType, actorId, date range, and search', async () => {
      const byAction = await request(app)
        .get('/api/v1/admin/settings/audit-logs?action=SERVICE_AREA_ACTIVATED')
        .set('Authorization', `Bearer ${auditReaderToken}`);
      expect(byAction.status).toBe(200);
      expect(byAction.body.data.items.some((e: { target: { entityId: string } }) => e.target.entityId === targetEntityA)).toBe(true);
      expect(byAction.body.data.items.every((e: { action: string }) => e.action === 'SERVICE_AREA_ACTIVATED')).toBe(true);

      const byActor = await request(app)
        .get(`/api/v1/admin/settings/audit-logs?actorType=STAFF&actorId=${actorStaffId}`)
        .set('Authorization', `Bearer ${auditReaderToken}`);
      expect(byActor.status).toBe(200);
      expect(byActor.body.data.items.length).toBe(1);
      expect(byActor.body.data.items[0].target.label).toBe('Bengaluru Hub');

      const byDateAndSearch = await request(app)
        .get(
          '/api/v1/admin/settings/audit-logs?entityType=PRODUCT&startDate=2026-11-10T00:00:00.000Z&endDate=2026-11-20T00:00:00.000Z&search=OPC',
        )
        .set('Authorization', `Bearer ${auditReaderToken}`);
      expect(byDateAndSearch.status).toBe(200);
      expect(byDateAndSearch.body.data.items.some((e: { target: { entityId: string } }) => e.target.entityId === targetEntityB)).toBe(true);
    });

    it('rejects invalid query params and exposes no mutation endpoints on audit logs', async () => {
      const badDate = await request(app)
        .get('/api/v1/admin/settings/audit-logs?startDate=not-a-date')
        .set('Authorization', `Bearer ${auditReaderToken}`);
      expect(badDate.status).toBe(400);

      const delRes = await request(app)
        .delete('/api/v1/admin/settings/audit-logs/some-id')
        .set('Authorization', `Bearer ${auditReaderToken}`);
      expect(delRes.status).toBe(404);
    });
  });
});
