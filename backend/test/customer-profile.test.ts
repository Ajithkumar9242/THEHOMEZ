import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { Application } from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import {
  CUSTOMER_PROFILE_ERROR_CODES,
  UserStatus,
  UserType,
} from '@thehomez/shared-types';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/database.js';
import { UserModel, type IUserDocument } from '../src/models/user.model.js';
import { PartnerModel } from '../src/models/partner.model.js';
import { AdminSessionModel } from '../src/models/admin-session.model.js';
import { RefreshTokenModel } from '../src/models/refresh-token.model.js';
import { TokenService } from '../src/services/token/token.service.js';

describe('Phase 2.2: Customer Profile & Account Management (Backend)', () => {
  let isDbConnected = false;
  let app: Application;
  let tokenService: TokenService;

  let customerA: IUserDocument;
  let customerB: IUserDocument;
  let suspendedCustomer: IUserDocument;
  let partnerUser: IUserDocument;
  let staffUser: IUserDocument;

  let tokenA: string;
  let tokenB: string;
  let suspendedToken: string;
  let partnerToken: string;
  let staffToken: string;

  const createdUserIds: mongoose.Types.ObjectId[] = [];
  const createdPartnerIds: mongoose.Types.ObjectId[] = [];

  beforeAll(async () => {
    try {
      await connectDatabase();
      isDbConnected = mongoose.connection.readyState === 1;
    } catch {
      isDbConnected = false;
    }

    tokenService = new TokenService();
    app = createApp();

    if (!isDbConnected) return;

    await UserModel.syncIndexes();

    const partnerDoc = await PartnerModel.create({
      businessName: 'Profile Test Partner',
      phone: '+919666690005',
      serviceAreaIds: [],
      status: 'ACTIVE',
    });
    createdPartnerIds.push(partnerDoc._id);

    customerA = await UserModel.create({
      phone: '+919666600001',
      userType: UserType.CUSTOMER,
      status: UserStatus.ACTIVE,
      roles: [],
    });

    customerB = await UserModel.create({
      phone: '+919666600002',
      userType: UserType.CUSTOMER,
      status: UserStatus.ACTIVE,
      email: 'customer.b@example.com',
      roles: ['B2B_CUSTOMER'],
      metadata: { name: 'Builder B' },
    });

    suspendedCustomer = await UserModel.create({
      phone: '+919666600003',
      userType: UserType.CUSTOMER,
      status: UserStatus.SUSPENDED,
      roles: [],
    });

    partnerUser = await UserModel.create({
      phone: '+919666600005',
      userType: UserType.PARTNER,
      status: UserStatus.ACTIVE,
      partnerId: partnerDoc._id,
      roles: [],
    });

    staffUser = await UserModel.create({
      phone: '+919666600006',
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: [],
    });

    createdUserIds.push(
      customerA._id,
      customerB._id,
      suspendedCustomer._id,
      partnerUser._id,
      staffUser._id,
    );

    tokenA = tokenService.signAccessToken(customerA);
    tokenB = tokenService.signAccessToken(customerB);
    suspendedToken = tokenService.signAccessToken(suspendedCustomer);
    partnerToken = tokenService.signAccessToken(partnerUser);
    const staffTokens = await tokenService.generateTokenPair(staffUser);
    staffToken = staffTokens.accessToken;
  });

  beforeEach(async () => {
    if (!isDbConnected) return;
    await UserModel.updateOne(
      { _id: customerA._id },
      { $unset: { email: 1, 'metadata.name': 1 } },
    );
  });

  afterAll(async () => {
    if (!isDbConnected) return;
    if (createdUserIds.length > 0) {
      const uIds = [...createdUserIds];
      createdUserIds.length = 0;
      const adminSessionIds = (
        await AdminSessionModel.find({ userId: { $in: uIds } }).select('_id').lean()
      ).map((d) => d._id);
      if (adminSessionIds.length > 0) {
        await AdminSessionModel.deleteMany({ _id: { $in: adminSessionIds } });
      }
      const refreshIds = (
        await RefreshTokenModel.find({ userId: { $in: uIds } }).select('_id').lean()
      ).map((d) => d._id);
      if (refreshIds.length > 0) {
        await RefreshTokenModel.deleteMany({ _id: { $in: refreshIds } });
      }
      await UserModel.deleteMany({ _id: { $in: uIds } });
    }
    if (createdPartnerIds.length > 0) {
      const pIds = [...createdPartnerIds];
      createdPartnerIds.length = 0;
      await PartnerModel.deleteMany({ _id: { $in: pIds } });
    }
    await disconnectDatabase();
  });

  it('retrieves authenticated customer profile without exposing internal IDs or security fields', async () => {
    if (!isDbConnected) return;

    const res = await request(app)
      .get('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenB}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      name: 'Builder B',
      phone: '+919666600002',
      email: 'customer.b@example.com',
      status: UserStatus.ACTIVE,
      customerSegment: 'B2B',
    });
    expect(res.body.data.id).toBeUndefined();
    expect(res.body.data._id).toBeUndefined();
    expect(res.body.data.roles).toBeUndefined();
    expect(res.body.data.permissions).toBeUndefined();
    expect(res.body.data.passwordHash).toBeUndefined();
  });

  it('updates name and email with trimming/lowercasing and clears fields cleanly preserving sparse email index', async () => {
    if (!isDbConnected) return;

    const updateRes = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: '  Ramesh Contractor  ',
        email: '  Ramesh.Site@Example.COM ',
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.name).toBe('Ramesh Contractor');
    expect(updateRes.body.data.email).toBe('ramesh.site@example.com');
    expect(updateRes.body.data.phone).toBe('+919666600001');

    // Clearing email/name via null or empty string unsets cleanly without sparse index conflict
    const clearRes = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: '',
        email: null,
      });

    expect(clearRes.status).toBe(200);
    expect(clearRes.body.data.name).toBeNull();
    expect(clearRes.body.data.email).toBeNull();
  });

  it('rejects invalid input and unauthorized field updates with 400 VALIDATION_ERROR', async () => {
    if (!isDbConnected) return;

    const badEmail = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ email: 'not-an-email' });
    expect(badEmail.status).toBe(400);
    expect(badEmail.body.error.code).toBe('VALIDATION_ERROR');

    const shortName = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'A' });
    expect(shortName.status).toBe(400);

    const emptyBody = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(emptyBody.status).toBe(400);

    const phoneAttempt = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Valid Name', phone: '+919999999999' });
    expect(phoneAttempt.status).toBe(400);

    const roleAttempt = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ roles: ['B2B_CUSTOMER'] });
    expect(roleAttempt.status).toBe(400);
  });

  it('returns 409 EMAIL_ALREADY_IN_USE when updating to an email owned by another user', async () => {
    if (!isDbConnected) return;

    const res = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ email: 'customer.b@example.com' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe(CUSTOMER_PROFILE_ERROR_CODES.EMAIL_ALREADY_IN_USE);
  });

  it('enforces authentication, customer-only access, active status, and anti-IDOR spoofing checks', async () => {
    if (!isDbConnected) return;

    const unauth = await request(app).get('/api/v1/customer/profile');
    expect(unauth.status).toBe(401);

    const suspended = await request(app)
      .get('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${suspendedToken}`);
    expect(suspended.status).toBe(401);

    const partner = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ name: 'Partner Attempt' });
    expect(partner.status).toBe(403);
    expect(partner.body.error.code).toBe(CUSTOMER_PROFILE_ERROR_CODES.CUSTOMER_IDENTITY_REQUIRED);

    const staff = await request(app)
      .get('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staff.status).toBe(403);
    expect(staff.body.error.code).toBe(CUSTOMER_PROFILE_ERROR_CODES.CUSTOMER_IDENTITY_REQUIRED);

    const spoofQuery = await request(app)
      .patch(`/api/v1/customer/profile?userId=${customerB._id.toString()}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Spoofed' });
    expect(spoofQuery.status).toBe(403);
    expect(spoofQuery.body.error.code).toBe('CUSTOMER_IDENTITY_MISMATCH');
  });

  it('persists, validates, and clears preferredPincode on customer profile', async () => {
    if (!isDbConnected) return;

    const invalidRes = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ preferredPincode: '5600' });
    expect(invalidRes.status).toBe(400);

    const setRes = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ preferredPincode: '560037' });
    expect(setRes.status).toBe(200);
    expect(setRes.body.data.preferredPincode).toBe('560037');

    const getRes = await request(app)
      .get('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.preferredPincode).toBe('560037');

    const clearRes = await request(app)
      .patch('/api/v1/customer/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ preferredPincode: null });
    expect(clearRes.status).toBe(200);
    expect(clearRes.body.data.preferredPincode).toBeNull();
  });
});
