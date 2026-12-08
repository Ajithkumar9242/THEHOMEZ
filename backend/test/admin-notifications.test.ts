import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/database.js';
import { AuditLogModel } from '../src/models/audit-log.model.js';
import { NotificationLogModel } from '../src/models/notification-log.model.js';
import { NotificationTemplateModel } from '../src/models/notification-template.model.js';
import { PhoneOtpModel } from '../src/models/phone-otp.model.js';
import { RoleModel } from '../src/models/role.model.js';
import { UserModel } from '../src/models/user.model.js';
import { OtpService } from '../src/services/otp/otp.service.js';
import { MockOtpProvider } from '../src/services/otp/mock-otp.provider.js';
import { TokenService } from '../src/services/token/token.service.js';
import { registerTestFixture } from '../src/database/test-guard.js';
import { cleanupStaffTestSessions, createStaffTestSession } from './helpers/staff-test-session.js';
import { PermissionCode, UserStatus, UserType } from '@thehomez/shared-types';
import type { Application } from 'express';

describe('Notifications Administration (FR-NOTIF-002..004, FR-ADM-008)', () => {
  let app: Application;
  let tokenService: TokenService;
  let isDbConnected = false;

  let settingsWriterToken: string;
  let auditReaderToken: string;
  let basicStaffToken: string;
  let customerToken: string;

  const createdRoleIds: Types.ObjectId[] = [];
  const createdUserIds: Types.ObjectId[] = [];
  const createdTemplateIds: Types.ObjectId[] = [];
  const createdLogIds: Types.ObjectId[] = [];
  const createdStaffSessionIds: string[] = [];

  beforeAll(async () => {
    await connectDatabase();
    isDbConnected = true;
    tokenService = new TokenService();
    app = createApp();

    NotificationTemplateModel.schema.post('save', function (doc: { _id?: Types.ObjectId }) {
      if (doc?._id && !createdTemplateIds.some((id) => id.equals(doc._id!))) {
        createdTemplateIds.push(doc._id);
      }
    });
    NotificationLogModel.schema.post('save', function (doc: { _id?: Types.ObjectId }) {
      if (doc?._id && !createdLogIds.some((id) => id.equals(doc._id!))) {
        createdLogIds.push(doc._id);
      }
    });

    const writerRole = await RoleModel.findOneAndUpdate(
      { code: 'NOTIF_TEST_WRITER' },
      {
        code: 'NOTIF_TEST_WRITER',
        name: 'Notif Test Writer',
        userType: UserType.STAFF,
        isSystemManaged: false,
        permissions: [PermissionCode.SETTINGS_WRITE],
      },
      { upsert: true, new: true },
    );
    const readerRole = await RoleModel.findOneAndUpdate(
      { code: 'NOTIF_TEST_READER' },
      {
        code: 'NOTIF_TEST_READER',
        name: 'Notif Test Reader',
        userType: UserType.STAFF,
        isSystemManaged: false,
        permissions: [PermissionCode.AUDIT_READ],
      },
      { upsert: true, new: true },
    );
    const basicRole = await RoleModel.findOneAndUpdate(
      { code: 'NOTIF_TEST_BASIC' },
      {
        code: 'NOTIF_TEST_BASIC',
        name: 'Notif Test Basic',
        userType: UserType.STAFF,
        isSystemManaged: false,
        permissions: [PermissionCode.CATALOG_READ],
      },
      { upsert: true, new: true },
    );
    const custRole = await RoleModel.findOneAndUpdate(
      { code: 'NOTIF_TEST_CUSTOMER' },
      {
        code: 'NOTIF_TEST_CUSTOMER',
        name: 'Notif Test Customer',
        userType: UserType.CUSTOMER,
        isSystemManaged: false,
        permissions: [],
      },
      { upsert: true, new: true },
    );
    for (const r of [writerRole, readerRole, basicRole, custRole]) {
      if (r) {
        createdRoleIds.push(r._id);
        registerTestFixture('Role', r._id);
      }
    }

    const writerUser = (await UserModel.findOneAndUpdate(
      { phone: '+919777000001' },
      {
        phone: '+919777000001',
        userType: UserType.STAFF,
        status: UserStatus.ACTIVE,
        roles: ['NOTIF_TEST_WRITER'],
      },
      { upsert: true, new: true },
    ))!;
    const readerUser = (await UserModel.findOneAndUpdate(
      { phone: '+919777000002' },
      {
        phone: '+919777000002',
        userType: UserType.STAFF,
        status: UserStatus.ACTIVE,
        roles: ['NOTIF_TEST_READER'],
      },
      { upsert: true, new: true },
    ))!;
    const basicUser = (await UserModel.findOneAndUpdate(
      { phone: '+919777000003' },
      {
        phone: '+919777000003',
        userType: UserType.STAFF,
        status: UserStatus.ACTIVE,
        roles: ['NOTIF_TEST_BASIC'],
      },
      { upsert: true, new: true },
    ))!;
    const customerUser = (await UserModel.findOneAndUpdate(
      { phone: '+919777000004' },
      {
        phone: '+919777000004',
        userType: UserType.CUSTOMER,
        status: UserStatus.ACTIVE,
        roles: ['NOTIF_TEST_CUSTOMER'],
      },
      { upsert: true, new: true },
    ))!;

    for (const u of [writerUser, readerUser, basicUser, customerUser]) {
      createdUserIds.push(u._id);
      registerTestFixture('User', u._id);
    }

    const s1 = await createStaffTestSession(tokenService, writerUser);
    const s2 = await createStaffTestSession(tokenService, readerUser);
    const s3 = await createStaffTestSession(tokenService, basicUser);
    createdStaffSessionIds.push(s1.sessionId, s2.sessionId, s3.sessionId);
    settingsWriterToken = s1.accessToken;
    auditReaderToken = s2.accessToken;
    basicStaffToken = s3.accessToken;
    customerToken = tokenService.signAccessToken(customerUser);

    const log = await NotificationLogModel.create({
      templateCode: 'ORDER_PLACED_SMS',
      eventCode: 'ORDER_PLACED',
      channel: 'SMS',
      provider: 'Mock OTP Provider',
      status: 'STUBBED',
      recipientMasked: '+91******0001',
      timestamp: new Date(),
    });
    createdLogIds.push(log._id);
  });

  afterAll(async () => {
    if (!isDbConnected) return;
    await cleanupStaffTestSessions(createdStaffSessionIds.splice(0));
    if (createdTemplateIds.length > 0) {
      await NotificationTemplateModel.deleteMany({ _id: { $in: createdTemplateIds } });
    }
    if (createdLogIds.length > 0) {
      await NotificationLogModel.deleteMany({ _id: { $in: createdLogIds } });
    }
    if (createdUserIds.length > 0) {
      await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    }
    if (createdRoleIds.length > 0) {
      await RoleModel.deleteMany({ _id: { $in: createdRoleIds } });
    }
    await disconnectDatabase();
  });

  it('enforces RBAC on template mutations, reads, channels, and logs', async () => {
    expect((await request(app).get('/api/v1/admin/notifications/channels')).status).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/notifications/channels')
          .set('Authorization', `Bearer ${customerToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/notifications/channels')
          .set('Authorization', `Bearer ${basicStaffToken}`)
      ).status,
    ).toBe(403);

    const createForbidden = await request(app)
      .post('/api/v1/admin/notifications/templates')
      .set('Authorization', `Bearer ${auditReaderToken}`)
      .send({
        code: 'TEST_FORBIDDEN',
        eventCode: 'ORDER_PLACED',
        name: 'Forbidden',
        channel: 'SMS',
        body: 'Hi',
        variables: [],
      });
    expect(createForbidden.status).toBe(403);
  });

  it('creates, validates, updates, previews, and audits notification templates', async () => {
    // Rejects undeclared variables
    const invalidVars = await request(app)
      .post('/api/v1/admin/notifications/templates')
      .set('Authorization', `Bearer ${settingsWriterToken}`)
      .send({
        code: 'ORDER_CONFIRMED_SMS',
        eventCode: 'ORDER_PLACED',
        name: 'Order Confirmed SMS',
        channel: 'SMS',
        body: 'Order {{orderNumber}} for {{customerName}} confirmed.',
        variables: ['orderNumber'],
      });
    expect(invalidVars.status).toBe(400);
    expect(invalidVars.body.error.code).toBe('UNDECLARED_TEMPLATE_VARIABLES');

    // Rejects EMAIL without subject
    const missingSubject = await request(app)
      .post('/api/v1/admin/notifications/templates')
      .set('Authorization', `Bearer ${settingsWriterToken}`)
      .send({
        code: 'ORDER_CONFIRMED_EMAIL',
        eventCode: 'ORDER_PLACED',
        name: 'Order Confirmed Email',
        channel: 'EMAIL',
        body: 'Order {{orderNumber}} confirmed.',
        variables: ['orderNumber'],
      });
    expect(missingSubject.status).toBe(400);
    expect(missingSubject.body.error.code).toBe('TEMPLATE_SUBJECT_REQUIRED');

    // Valid creation
    const created = await request(app)
      .post('/api/v1/admin/notifications/templates')
      .set('Authorization', `Bearer ${settingsWriterToken}`)
      .send({
        code: 'ORDER_CONFIRMED_SMS',
        eventCode: 'ORDER_PLACED',
        name: 'Order Confirmed SMS',
        channel: 'SMS',
        body: 'Order {{orderNumber}} for {{customerName}} confirmed.',
        variables: ['orderNumber', 'customerName'],
        providerTemplateId: 'DLT_12345',
      });
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;

    // Duplicate code -> 409
    const dup = await request(app)
      .post('/api/v1/admin/notifications/templates')
      .set('Authorization', `Bearer ${settingsWriterToken}`)
      .send({
        code: 'ORDER_CONFIRMED_SMS',
        eventCode: 'ORDER_PLACED',
        name: 'Duplicate',
        channel: 'SMS',
        body: 'Hi',
        variables: [],
      });
    expect(dup.status).toBe(409);

    // Update template & verify audit log
    const updated = await request(app)
      .patch(`/api/v1/admin/notifications/templates/${id}`)
      .set('Authorization', `Bearer ${settingsWriterToken}`)
      .send({ name: 'Order Confirmed SMS v2', isActive: false });
    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe('Order Confirmed SMS v2');
    expect(updated.body.data.isActive).toBe(false);

    const audits = await AuditLogModel.find({ 'target.entityId': id }).sort({ timestamp: 1 });
    expect(audits.map((a) => a.action)).toEqual([
      'NOTIFICATION_TEMPLATE_CREATED',
      'NOTIFICATION_TEMPLATE_UPDATED',
    ]);

    // Preview template
    const preview = await request(app)
      .post('/api/v1/admin/notifications/templates/preview')
      .set('Authorization', `Bearer ${auditReaderToken}`)
      .send({
        body: 'Order {{orderNumber}} for {{customerName}} confirmed.',
        variables: ['orderNumber', 'customerName'],
        sampleValues: { orderNumber: 'THZ-1001' },
      });
    expect(preview.status).toBe(200);
    expect(preview.body.data.renderedBody).toBe('Order THZ-1001 for {{customerName}} confirmed.');
    expect(preview.body.data.missingVariables).toEqual(['customerName']);
  });

  it('lists supported SRS channels without exposing secrets and queries delivery logs', async () => {
    const channelsRes = await request(app)
      .get('/api/v1/admin/notifications/channels')
      .set('Authorization', `Bearer ${auditReaderToken}`);
    expect(channelsRes.status).toBe(200);
    expect(channelsRes.body.data.map((c: { channel: string }) => c.channel)).toEqual([
      'SMS',
      'EMAIL',
      'PUSH',
    ]);

    const logsRes = await request(app)
      .get('/api/v1/admin/notifications/logs?channel=SMS&status=STUBBED')
      .set('Authorization', `Bearer ${auditReaderToken}`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.data.items.length).toBeGreaterThanOrEqual(1);
    expect(logsRes.body.data.items[0].recipientMasked).toBe('+91******0001');
  });

  it('persists sanitized NotificationLogModel entries from OtpService delivery flows and survives log write failures', async () => {
    const phoneSuccess = '+919876540009';
    const otpService = new OtpService(new MockOtpProvider());
    const challenge = await otpService.requestOtp(phoneSuccess, UserType.CUSTOMER, 'corr-otp-ok');
    expect(challenge.message).toBe('OTP challenge dispatched successfully');

    const latestOtp = MockOtpProvider.getLatestCapturedOtp(phoneSuccess);
    expect(latestOtp).toBeDefined();

    // Verify Admin delivery history returns the real OTP log with masked recipient and zero plaintext OTP/secrets
    const logsRes = await request(app)
      .get('/api/v1/admin/notifications/logs?eventCode=OTP_CHALLENGE&search=0009')
      .set('Authorization', `Bearer ${auditReaderToken}`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.data.items.length).toBe(1);
    const entry = logsRes.body.data.items[0];
    expect(entry.channel).toBe('SMS');
    expect(entry.provider).toBe('mock');
    expect(entry.status).toBe('STUBBED');
    expect(entry.recipientMasked).toBe('+919****0009');
    expect(JSON.stringify(entry)).not.toContain(phoneSuccess);
    expect(JSON.stringify(entry)).not.toContain(latestOtp!);

    // Failed delivery attempt persists FAILED log and still throws OTP_DELIVERY_FAILED
    const failingService = new OtpService({
      providerName: 'msg91',
      async sendOtp() {
        throw new Error('Upstream gateway timeout');
      },
    });
    await expect(
      failingService.requestOtp('+919876540010', UserType.CUSTOMER, 'corr-otp-fail'),
    ).rejects.toMatchObject({ code: 'OTP_DELIVERY_FAILED', statusCode: 502 });

    const failedLogs = await request(app)
      .get('/api/v1/admin/notifications/logs?status=FAILED&search=0010')
      .set('Authorization', `Bearer ${auditReaderToken}`);
    expect(failedLogs.status).toBe(200);
    expect(failedLogs.body.data.items.length).toBe(1);
    expect(failedLogs.body.data.items[0].recipientMasked).toBe('+919****0010');
    expect(failedLogs.body.data.items[0].errorCode).toBe('OTP_DELIVERY_FAILED');

    // Log persistence failure must not misrepresent a successful OTP delivery
    vi.spyOn(NotificationLogModel, 'create').mockRejectedValueOnce(new Error('Log store unavailable'));
    const resilient = await otpService.requestOtp('+919876540011', UserType.CUSTOMER, 'corr-otp-res');
    expect(resilient.message).toBe('OTP challenge dispatched successfully');
    vi.restoreAllMocks();

    // Clean up PhoneOtp documents created by OtpService by _id
    const otpDocs = await PhoneOtpModel.find({
      phone: { $in: [phoneSuccess, '+919876540010', '+919876540011'] },
    }).select('_id');
    if (otpDocs.length > 0) {
      await PhoneOtpModel.deleteMany({ _id: { $in: otpDocs.map((d) => d._id) } });
    }
  });
});
