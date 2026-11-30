import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import type { Application } from 'express';
import { Types } from 'mongoose';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/database.js';
import { UserModel, type IUserDocument } from '../src/models/user.model.js';
import { ServiceAreaModel } from '../src/models/service-area.model.js';
import { PartnerModel } from '../src/models/partner.model.js';
import { RoleModel } from '../src/models/role.model.js';
import { OrderModel } from '../src/models/order.model.js';
import { FulfilmentUnitModel } from '../src/models/fulfilment-unit.model.js';
import { OrderAuditLogModel } from '../src/models/order-audit-log.model.js';
import { TokenService } from '../src/services/token/token.service.js';
import { registerTestFixture } from '../src/database/test-guard.js';
import {
  UserType,
  UserStatus,
  PermissionCode,
  ParentOrderStatus,
  FulfilmentStatus,
  PaymentStatus,
  DeliveryMode,
} from '@thehomez/shared-types';

describe('Admin Orders Module — API & RBAC Integration Tests (ADM-13)', () => {
  let app: Application;
  let tokenService: TokenService;

  // Staff tokens
  let superAdminToken: string;
  let orderReaderToken: string;
  let orderCancellerToken: string;
  let orderReassignerToken: string;
  let fulfilmentUpdaterToken: string;
  let staffNoPermToken: string;
  let customerToken: string;

  // Staff User documents
  let superAdmin: IUserDocument;
  let orderReader: IUserDocument;
  let orderCanceller: IUserDocument;
  let orderReassigner: IUserDocument;
  let fulfilmentUpdater: IUserDocument;
  let staffNoPerm: IUserDocument;

  // Fixtures
  let testServiceArea1: any;
  let testServiceArea2: any;
  let testPartnerA: any;
  let testPartnerB: any;
  let testPartnerInactive: any;
  let testCustomer: IUserDocument;
  let testOrder1: any;
  let testOrder2: any;
  let testFulfilmentUnit1: any;
  let testFulfilmentUnit2: any;

  beforeAll(async () => {
    await connectDatabase(undefined, { serverSelectionTimeoutMS: 30000 });
    tokenService = new TokenService();
    app = createApp();

    // 1. Clean previous test artifacts
    const oldUsers = await UserModel.find(
      { phone: { $in: ['+919988001001', '+919988001002', '+919988001003', '+919988001004', '+919988001005', '+919988001006', '+919988001007'] } },
      { _id: 1 },
    ).lean();
    if (oldUsers.length > 0) {
      for (const u of oldUsers) registerTestFixture('User', u._id);
      await UserModel.deleteMany({ _id: { $in: oldUsers.map((d: any) => d._id) } });
    }

    const oldSAs = await ServiceAreaModel.find({ code: { $in: ['TEST-ORD-SA-1', 'TEST-ORD-SA-2'] } }, { _id: 1 }).lean();
    if (oldSAs.length > 0) {
      for (const sa of oldSAs) registerTestFixture('ServiceArea', sa._id);
      await ServiceAreaModel.deleteMany({ _id: { $in: oldSAs.map((d: any) => d._id) } });
    }

    const oldPartners = await PartnerModel.find({ phone: { $in: ['+919988002001', '+919988002002', '+919988002003'] } }, { _id: 1 }).lean();
    if (oldPartners.length > 0) {
      for (const p of oldPartners) registerTestFixture('Partner', p._id);
      await PartnerModel.deleteMany({ _id: { $in: oldPartners.map((d: any) => d._id) } });
    }

    const oldOrders = await OrderModel.find({ orderNumber: /^THZ-TEST-/ }, { _id: 1 }).lean();
    if (oldOrders.length > 0) {
      for (const o of oldOrders) registerTestFixture('Order', o._id);
      await OrderModel.deleteMany({ _id: { $in: oldOrders.map((d: any) => d._id) } });
    }

    const oldUnits = await FulfilmentUnitModel.find({ fulfilmentUnitNumber: /^THZ-TEST-/ }, { _id: 1 }).lean();
    if (oldUnits.length > 0) {
      for (const u of oldUnits) registerTestFixture('FulfilmentUnit', u._id);
      await FulfilmentUnitModel.deleteMany({ _id: { $in: oldUnits.map((d: any) => d._id) } });
    }

    // 2. Service Areas
    testServiceArea1 = await ServiceAreaModel.create({
      code: 'TEST-ORD-SA-1',
      name: 'Bengaluru South Hub',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincodes: ['560034', '560095'],
      isActive: true,
    });
    registerTestFixture('ServiceArea', testServiceArea1._id);

    testServiceArea2 = await ServiceAreaModel.create({
      code: 'TEST-ORD-SA-2',
      name: 'Mysuru Central Hub',
      city: 'Mysuru',
      state: 'Karnataka',
      pincodes: ['570001'],
      isActive: true,
    });
    registerTestFixture('ServiceArea', testServiceArea2._id);

    // 3. Partners
    testPartnerA = await PartnerModel.create({
      businessName: 'Apex Building Supplies Yard',
      phone: '+919988002001',
      email: 'apex@testyard.com',
      serviceAreaIds: [testServiceArea1._id],
      status: 'ACTIVE',
      deliveryMode: DeliveryMode.PARTNER_MANAGED,
      coverageVersion: 0,
    });
    registerTestFixture('Partner', testPartnerA._id);

    testPartnerB = await PartnerModel.create({
      businessName: 'National Steel & Hardware Co',
      phone: '+919988002002',
      email: 'national@testyard.com',
      serviceAreaIds: [testServiceArea1._id, testServiceArea2._id],
      status: 'ACTIVE',
      deliveryMode: DeliveryMode.PLATFORM_MANAGED,
      coverageVersion: 0,
    });
    registerTestFixture('Partner', testPartnerB._id);

    testPartnerInactive = await PartnerModel.create({
      businessName: 'Inactive Merchant Facility',
      phone: '+919988002003',
      email: 'inactive@testyard.com',
      serviceAreaIds: [testServiceArea1._id],
      status: 'SUSPENDED',
      deliveryMode: DeliveryMode.PARTNER_MANAGED,
      coverageVersion: 0,
    });
    registerTestFixture('Partner', testPartnerInactive._id);

    // 3b. Roles for RBAC
    const oldRoles = await RoleModel.find({ code: /^TEST_ROLE_ORD_/ }, { _id: 1 }).lean();
    if (oldRoles.length > 0) {
      for (const r of oldRoles) registerTestFixture('Role', r._id);
      await RoleModel.deleteMany({ _id: { $in: oldRoles.map((d: any) => d._id) } });
    }

    const seededRoles = await RoleModel.create([
      {
        code: 'TEST_ROLE_ORD_VIEWER',
        name: 'Order Viewer Test Role',
        userType: UserType.STAFF,
        isSystemManaged: false,
        permissions: [PermissionCode.ORDER_READ],
      },
      {
        code: 'TEST_ROLE_ORD_CANCELLER',
        name: 'Order Canceller Test Role',
        userType: UserType.STAFF,
        isSystemManaged: false,
        permissions: [PermissionCode.ORDER_READ, PermissionCode.ORDER_CANCEL],
      },
      {
        code: 'TEST_ROLE_ORD_REASSIGNER',
        name: 'Order Reassigner Test Role',
        userType: UserType.STAFF,
        isSystemManaged: false,
        permissions: [PermissionCode.ORDER_READ, PermissionCode.ORDER_REASSIGN],
      },
      {
        code: 'TEST_ROLE_ORD_FULFILMENT',
        name: 'Order Fulfilment Test Role',
        userType: UserType.STAFF,
        isSystemManaged: false,
        permissions: [PermissionCode.ORDER_READ, PermissionCode.FULFILMENT_UPDATE],
      },
    ]);
    for (const r of seededRoles) registerTestFixture('Role', r._id);

    // 4. Users
    superAdmin = await UserModel.create({
      phone: '+919988001001',
      email: 'superadmin@thehomez.test',
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: ['SUPER_ADMIN'],
    });
    registerTestFixture('User', superAdmin._id);

    orderReader = await UserModel.create({
      phone: '+919988001002',
      email: 'reader@thehomez.test',
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: ['TEST_ROLE_ORD_VIEWER'],
    });
    registerTestFixture('User', orderReader._id);

    orderCanceller = await UserModel.create({
      phone: '+919988001003',
      email: 'canceller@thehomez.test',
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: ['TEST_ROLE_ORD_CANCELLER'],
    });
    registerTestFixture('User', orderCanceller._id);

    orderReassigner = await UserModel.create({
      phone: '+919988001004',
      email: 'reassigner@thehomez.test',
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: ['TEST_ROLE_ORD_REASSIGNER'],
    });
    registerTestFixture('User', orderReassigner._id);

    fulfilmentUpdater = await UserModel.create({
      phone: '+919988001005',
      email: 'fulfilment@thehomez.test',
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: ['TEST_ROLE_ORD_FULFILMENT'],
    });
    registerTestFixture('User', fulfilmentUpdater._id);

    staffNoPerm = await UserModel.create({
      phone: '+919988001006',
      email: 'noperm@thehomez.test',
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: [],
    });
    registerTestFixture('User', staffNoPerm._id);

    testCustomer = await UserModel.create({
      phone: '+919988001007',
      email: 'rajesh.kumar@example.com',
      userType: UserType.CUSTOMER,
      status: UserStatus.ACTIVE,
      roles: [],
      metadata: { name: 'Rajesh Kumar' },
    });
    registerTestFixture('User', testCustomer._id);

    // 5. Tokens
    superAdminToken = tokenService.signAccessToken(superAdmin, 'session-superadmin');
    orderReaderToken = tokenService.signAccessToken(orderReader, 'session-reader');
    orderCancellerToken = tokenService.signAccessToken(orderCanceller, 'session-canceller');
    orderReassignerToken = tokenService.signAccessToken(orderReassigner, 'session-reassigner');
    fulfilmentUpdaterToken = tokenService.signAccessToken(fulfilmentUpdater, 'session-fulfilment');
    staffNoPermToken = tokenService.signAccessToken(staffNoPerm, 'session-noperm');
    customerToken = tokenService.signAccessToken(testCustomer);

    // 6. Test Orders and Sub-orders
    const prodId1 = new Types.ObjectId();
    const prodId2 = new Types.ObjectId();

    testOrder1 = await OrderModel.create({
      orderNumber: 'THZ-TEST-ORD-0001',
      customerId: testCustomer._id,
      customerSegment: 'B2C',
      customerSnapshot: {
        name: 'Rajesh Kumar',
        phone: '+919988001007',
        email: 'rajesh.kumar@example.com',
      },
      deliveryAddressSnapshot: {
        addressId: new Types.ObjectId().toString(),
        label: 'Site Office',
        recipientName: 'Rajesh Site Engineer',
        phone: '+919988001007',
        streetAddress: 'Plot 42, HSR Layout Sector 2',
        landmark: 'Near BDA Complex',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560034',
      },
      serviceAreaId: testServiceArea1._id,
      serviceAreaSnapshot: {
        code: testServiceArea1.code,
        name: testServiceArea1.name,
        city: testServiceArea1.city,
        state: testServiceArea1.state,
      },
      items: [
        {
          productId: prodId1,
          sku: 'CEM-OPC-53',
          title: 'UltraTech Super Cement 53 Grade',
          brand: 'UltraTech',
          unitCode: 'BAG',
          quantityPrecision: 0,
          quantity: '50',
          unitPricePaise: 38000, // ₹380.00
          lineSubtotalPaise: 1900000, // ₹19,000.00
          taxRatePercentage: 18,
          taxPaise: 342000,
        },
      ],
      materialSubtotalPaise: 1900000,
      deliveryFeePaise: 50000, // ₹500.00
      taxTotalPaise: 342000,
      grandTotalPaise: 2292000,
      currency: 'INR',
      orderStatus: ParentOrderStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
      paymentMethod: 'UPI',
      statusHistory: [
        {
          status: ParentOrderStatus.CONFIRMED,
          changedBy: 'SYSTEM',
          timestamp: new Date(),
          reason: 'Initial order placement',
        },
      ],
      fulfilmentUnitIds: [],
    });
    registerTestFixture('Order', testOrder1._id);

    testFulfilmentUnit1 = await FulfilmentUnitModel.create({
      fulfilmentUnitNumber: 'THZ-TEST-ORD-0001-F1',
      parentOrderId: testOrder1._id,
      partnerId: testPartnerA._id,
      deliveryMode: DeliveryMode.PARTNER_MANAGED,
      items: testOrder1.items,
      subtotalPaise: 1900000,
      deliveryFeePaise: 50000,
      totalPaise: 1950000,
      fulfilmentStatus: FulfilmentStatus.ASSIGNED,
      statusHistory: [
        {
          status: FulfilmentStatus.ASSIGNED,
          changedBy: 'SYSTEM',
          timestamp: new Date(),
          reason: 'Auto-routed to primary yard',
        },
      ],
    });
    registerTestFixture('FulfilmentUnit', testFulfilmentUnit1._id);

    testOrder1.fulfilmentUnitIds.push(testFulfilmentUnit1._id);
    await testOrder1.save();

    // Order 2 (Multi-vendor order)
    testOrder2 = await OrderModel.create({
      orderNumber: 'THZ-TEST-ORD-0002',
      customerId: testCustomer._id,
      customerSegment: 'B2B',
      customerSnapshot: {
        name: 'Suresh Builder',
        phone: '+919988001007',
        email: 'suresh@buildcon.in',
      },
      deliveryAddressSnapshot: {
        addressId: new Types.ObjectId().toString(),
        label: 'Commercial Project Yard',
        recipientName: 'Suresh Supervisor',
        phone: '+919988001007',
        streetAddress: 'Sy No 88, Bellandur Ring Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560034',
      },
      serviceAreaId: testServiceArea1._id,
      serviceAreaSnapshot: {
        code: testServiceArea1.code,
        name: testServiceArea1.name,
        city: testServiceArea1.city,
        state: testServiceArea1.state,
      },
      items: [
        {
          productId: prodId2,
          sku: 'STEEL-TMT-12MM',
          title: 'Tata Tiscon 550D TMT Rebars 12mm',
          brand: 'Tata Tiscon',
          unitCode: 'TONNE',
          quantityPrecision: 2,
          quantity: '2.50',
          unitPricePaise: 6500000, // ₹65,000.00
          lineSubtotalPaise: 16250000,
          taxRatePercentage: 18,
          taxPaise: 2925000,
        },
      ],
      materialSubtotalPaise: 16250000,
      deliveryFeePaise: 150000,
      taxTotalPaise: 2925000,
      grandTotalPaise: 19325000,
      currency: 'INR',
      orderStatus: ParentOrderStatus.CONFIRMED,
      paymentStatus: PaymentStatus.AUTHORIZED,
      paymentMethod: 'NETBANKING',
      statusHistory: [],
      fulfilmentUnitIds: [],
    });
    registerTestFixture('Order', testOrder2._id);

    testFulfilmentUnit2 = await FulfilmentUnitModel.create({
      fulfilmentUnitNumber: 'THZ-TEST-ORD-0002-F1',
      parentOrderId: testOrder2._id,
      partnerId: testPartnerB._id,
      deliveryMode: DeliveryMode.PLATFORM_MANAGED,
      items: testOrder2.items,
      subtotalPaise: 16250000,
      deliveryFeePaise: 150000,
      totalPaise: 16400000,
      fulfilmentStatus: FulfilmentStatus.ACCEPTED,
      statusHistory: [
        {
          status: FulfilmentStatus.ACCEPTED,
          changedBy: 'SYSTEM',
          timestamp: new Date(),
        },
      ],
    });
    registerTestFixture('FulfilmentUnit', testFulfilmentUnit2._id);

    testOrder2.fulfilmentUnitIds.push(testFulfilmentUnit2._id);
    await testOrder2.save();
  });

  beforeEach(() => {
    vi.spyOn(TokenService.prototype, 'validateAdminSession').mockImplementation(
      async (sessionId: string) => {
        let matchedUserId = superAdmin._id;
        if (sessionId === 'session-reader') matchedUserId = orderReader._id;
        if (sessionId === 'session-canceller') matchedUserId = orderCanceller._id;
        if (sessionId === 'session-reassigner') matchedUserId = orderReassigner._id;
        if (sessionId === 'session-fulfilment') matchedUserId = fulfilmentUpdater._id;
        if (sessionId === 'session-noperm') matchedUserId = staffNoPerm._id;
        return {
          _id: sessionId,
          userId: matchedUserId,
          isRevoked: false,
          absoluteExpiresAt: new Date(Date.now() + 86400000),
          lastActivityAt: new Date(),
        } as any;
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    // Clean test fixtures strictly by registered _id
    const orderIds = [testOrder1?._id, testOrder2?._id].filter(Boolean);
    if (orderIds.length > 0) {
      const logs = await OrderAuditLogModel.find({ orderId: { $in: orderIds } }, { _id: 1 }).lean();
      for (const l of logs) registerTestFixture('OrderAuditLog', l._id);
      if (logs.length > 0) {
        await OrderAuditLogModel.deleteMany({ _id: { $in: logs.map((l: any) => l._id) } });
      }

      const unitIds = [testFulfilmentUnit1?._id, testFulfilmentUnit2?._id].filter(Boolean);
      if (unitIds.length > 0) {
        await FulfilmentUnitModel.deleteMany({ _id: { $in: unitIds } });
      }

      await OrderModel.deleteMany({ _id: { $in: orderIds } });
    }

    const partnerIds = [testPartnerA?._id, testPartnerB?._id, testPartnerInactive?._id].filter(Boolean);
    if (partnerIds.length > 0) {
      await PartnerModel.deleteMany({ _id: { $in: partnerIds } });
    }

    const saIds = [testServiceArea1?._id, testServiceArea2?._id].filter(Boolean);
    if (saIds.length > 0) {
      await ServiceAreaModel.deleteMany({ _id: { $in: saIds } });
    }

    const oldUsers = await UserModel.find(
      { phone: { $in: ['+919988001001', '+919988001002', '+919988001003', '+919988001004', '+919988001005', '+919988001006', '+919988001007'] } },
      { _id: 1 },
    ).lean();
    for (const u of oldUsers) registerTestFixture('User', u._id);
    if (oldUsers.length > 0) {
      await UserModel.deleteMany({ _id: { $in: oldUsers.map((u: any) => u._id) } });
    }

    const oldRoles = await RoleModel.find({ code: /^TEST_ROLE_ORD_/ }, { _id: 1 }).lean();
    for (const r of oldRoles) registerTestFixture('Role', r._id);
    if (oldRoles.length > 0) {
      await RoleModel.deleteMany({ _id: { $in: oldRoles.map((r: any) => r._id) } });
    }

    await disconnectDatabase();
  });

  describe('1. Authentication & RBAC Route Protection', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/v1/admin/orders');
      expect(res.status).toBe(401);
    });

    it('rejects customer tokens with 403 Forbidden (staffOnlyGuard)', async () => {
      const res = await request(app)
        .get('/api/v1/admin/orders')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(res.status).toBe(403);
    });

    it('rejects staff user lacking ORDER_READ permission with 403', async () => {
      const res = await request(app)
        .get('/api/v1/admin/orders')
        .set('Authorization', `Bearer ${staffNoPermToken}`);
      expect(res.status).toBe(403);
    });

    it('allows staff with ORDER_READ to access directory', async () => {
      const res = await request(app)
        .get('/api/v1/admin/orders')
        .set('Authorization', `Bearer ${orderReaderToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
    });
  });

  describe('2. Order Directory & Filtering (GET /api/v1/admin/orders)', () => {
    it('returns server-side paginated list of orders with expected metadata', async () => {
      const res = await request(app)
        .get('/api/v1/admin/orders?page=1&limit=10')
        .set('Authorization', `Bearer ${orderReaderToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('items');
      expect(res.body.data).toHaveProperty('total');
      expect(res.body.data).toHaveProperty('page', 1);
      expect(res.body.data).toHaveProperty('limit', 10);
      expect(res.body.data).toHaveProperty('totalPages');

      const found = res.body.data.items.find((o: any) => o.orderNumber === 'THZ-TEST-ORD-0001');
      expect(found).toBeDefined();
      expect(found.grandTotalPaise).toBe(2292000);
      expect(found.orderStatus).toBe(ParentOrderStatus.CONFIRMED);
    });

    it('filters orders by orderStatus', async () => {
      const res = await request(app)
        .get(`/api/v1/admin/orders?orderStatus=${ParentOrderStatus.CONFIRMED}`)
        .set('Authorization', `Bearer ${orderReaderToken}`);

      expect(res.status).toBe(200);
      res.body.data.items.forEach((item: any) => {
        expect(item.orderStatus).toBe(ParentOrderStatus.CONFIRMED);
      });
    });

    it('filters orders by paymentStatus', async () => {
      const res = await request(app)
        .get(`/api/v1/admin/orders?paymentStatus=${PaymentStatus.PAID}`)
        .set('Authorization', `Bearer ${orderReaderToken}`);

      expect(res.status).toBe(200);
      const found = res.body.data.items.find((o: any) => o.orderNumber === 'THZ-TEST-ORD-0001');
      expect(found).toBeDefined();
    });

    it('filters orders by partnerId', async () => {
      const res = await request(app)
        .get(`/api/v1/admin/orders?partnerId=${testPartnerA._id.toString()}`)
        .set('Authorization', `Bearer ${orderReaderToken}`);

      expect(res.status).toBe(200);
      const found = res.body.data.items.find((o: any) => o.orderNumber === 'THZ-TEST-ORD-0001');
      expect(found).toBeDefined();
    });

    it('searches orders by order number and customer name', async () => {
      const resOrderNum = await request(app)
        .get('/api/v1/admin/orders?search=THZ-TEST-ORD-0001')
        .set('Authorization', `Bearer ${orderReaderToken}`);

      expect(resOrderNum.status).toBe(200);
      expect(resOrderNum.body.data.items.length).toBe(1);
      expect(resOrderNum.body.data.items[0].orderNumber).toBe('THZ-TEST-ORD-0001');

      const resCustomerName = await request(app)
        .get('/api/v1/admin/orders?search=Rajesh')
        .set('Authorization', `Bearer ${orderReaderToken}`);

      expect(resCustomerName.status).toBe(200);
      expect(resCustomerName.body.data.items.length).toBeGreaterThanOrEqual(1);
    });

    it('handles search queries with no results gracefully', async () => {
      const res = await request(app)
        .get('/api/v1/admin/orders?search=NONEXISTENT_ORDER_99999')
        .set('Authorization', `Bearer ${orderReaderToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.items).toEqual([]);
      expect(res.body.data.total).toBe(0);
    });
  });

  describe('3. Order Detail Inspection (GET /api/v1/admin/orders/:id)', () => {
    it('returns 404 for unknown order ID', async () => {
      const nonExistentId = new Types.ObjectId().toString();
      const res = await request(app)
        .get(`/api/v1/admin/orders/${nonExistentId}`)
        .set('Authorization', `Bearer ${orderReaderToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('ORDER_NOT_FOUND');
    });

    it('returns full order detail by ID including child fulfilment units and partner info', async () => {
      const res = await request(app)
        .get(`/api/v1/admin/orders/${testOrder1._id.toString()}`)
        .set('Authorization', `Bearer ${orderReaderToken}`);

      expect(res.status).toBe(200);
      const detail = res.body.data;
      expect(detail.id).toBe(testOrder1._id.toString());
      expect(detail.orderNumber).toBe('THZ-TEST-ORD-0001');
      expect(detail.items.length).toBe(1);
      expect(detail.fulfilmentUnits.length).toBe(1);
      expect(detail.fulfilmentUnits[0].partnerBusinessName).toBe('Apex Building Supplies Yard');
      expect(detail.fulfilmentUnits[0].deliveryMode).toBe(DeliveryMode.PARTNER_MANAGED);
      expect(detail.deliveryAddress).toBeDefined();
      expect(detail.deliveryAddress.pincode).toBe('560034');
    });

    it('resolves order details by uppercase orderNumber parameter', async () => {
      const res = await request(app)
        .get('/api/v1/admin/orders/THZ-TEST-ORD-0001')
        .set('Authorization', `Bearer ${orderReaderToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.orderNumber).toBe('THZ-TEST-ORD-0001');
    });
  });

  describe('4. Administrative Cancellation (POST /api/v1/admin/orders/:id/cancel)', () => {
    it('rejects cancellation without ORDER_CANCEL permission with 403', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/orders/${testOrder1._id.toString()}/cancel`)
        .set('Authorization', `Bearer ${orderReaderToken}`)
        .send({ reason: 'Customer requested cancellation via call' });

      expect(res.status).toBe(403);
    });

    it('rejects cancellation with short reason (< 5 characters)', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/orders/${testOrder1._id.toString()}/cancel`)
        .set('Authorization', `Bearer ${orderCancellerToken}`)
        .send({ reason: 'No' });

      expect(res.status).toBe(400);
    });

    it('successfully cancels parent order and all active child fulfilment units', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/orders/${testOrder1._id.toString()}/cancel`)
        .set('Authorization', `Bearer ${orderCancellerToken}`)
        .send({ reason: 'Customer site project delayed indefinitely by heavy monsoon rainfall' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.orderStatus).toBe(ParentOrderStatus.CANCELLED);
      expect(res.body.data.paymentStatus).toBe(PaymentStatus.REFUND_PENDING);

      // Verify sub-order was cancelled
      const subOrder = res.body.data.fulfilmentUnits.find(
        (u: any) => u.id === testFulfilmentUnit1._id.toString(),
      );
      expect(subOrder.fulfilmentStatus).toBe(FulfilmentStatus.CANCELLED);

      // Verify audit log was created
      expect(res.body.data.auditLogs.length).toBeGreaterThanOrEqual(1);
      const cancelLog = res.body.data.auditLogs.find((l: any) => l.action === 'ORDER_CANCELLED');
      expect(cancelLog).toBeDefined();
      expect(cancelLog.actorEmail).toBe('canceller@thehomez.test');
    });

    it('rejects cancellation of an already cancelled order with 400', async () => {
      const res = await request(app)
        .post(`/api/v1/admin/orders/${testOrder1._id.toString()}/cancel`)
        .set('Authorization', `Bearer ${orderCancellerToken}`)
        .send({ reason: 'Attempting duplicate cancellation' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ORDER_ALREADY_CANCELLED');
    });

    it('rejects cancellation when order has in-flight sub-orders in DISPATCHED status with 400', async () => {
      const orderNum = 'THZ-TEST-ORD-INFLIGHT-1';
      const order = await OrderModel.create({
        orderNumber: orderNum,
        customerId: testCustomer._id,
        customerSegment: 'B2C',
        customerSnapshot: { name: 'Test InFlight', phone: '+919988001007', email: 'test@thehomez.test' },
        deliveryAddressSnapshot: testOrder1.deliveryAddressSnapshot,
        serviceAreaId: testServiceArea1._id,
        serviceAreaSnapshot: testOrder1.serviceAreaSnapshot,
        items: testOrder1.items,
        materialSubtotalPaise: 100000,
        deliveryFeePaise: 0,
        taxTotalPaise: 0,
        grandTotalPaise: 100000,
        currency: 'INR',
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: 'UPI',
        statusHistory: [],
        fulfilmentUnitIds: [],
      });
      registerTestFixture('Order', order._id);

      const unit = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: `${orderNum}-F1`,
        parentOrderId: order._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.DISPATCHED,
        statusHistory: [{ status: FulfilmentStatus.DISPATCHED, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unit._id);
      order.fulfilmentUnitIds.push(unit._id);
      await order.save();

      const res = await request(app)
        .post(`/api/v1/admin/orders/${order._id.toString()}/cancel`)
        .set('Authorization', `Bearer ${orderCancellerToken}`)
        .send({ reason: 'Attempting cancellation while driver is on the road' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ORDER_IN_FLIGHT_CANNOT_BE_CANCELLED');
    });

    it('rejects cancellation when order has in-flight sub-orders in FAILED_DELIVERY status with 400', async () => {
      const orderNum = 'THZ-TEST-ORD-INFLIGHT-2';
      const order = await OrderModel.create({
        orderNumber: orderNum,
        customerId: testCustomer._id,
        customerSegment: 'B2C',
        customerSnapshot: { name: 'Test InFlight 2', phone: '+919988001007', email: 'test2@thehomez.test' },
        deliveryAddressSnapshot: testOrder1.deliveryAddressSnapshot,
        serviceAreaId: testServiceArea1._id,
        serviceAreaSnapshot: testOrder1.serviceAreaSnapshot,
        items: testOrder1.items,
        materialSubtotalPaise: 100000,
        deliveryFeePaise: 0,
        taxTotalPaise: 0,
        grandTotalPaise: 100000,
        currency: 'INR',
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: 'UPI',
        statusHistory: [],
        fulfilmentUnitIds: [],
      });
      registerTestFixture('Order', order._id);

      const unit = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: `${orderNum}-F1`,
        parentOrderId: order._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.FAILED_DELIVERY,
        statusHistory: [{ status: FulfilmentStatus.FAILED_DELIVERY, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unit._id);
      order.fulfilmentUnitIds.push(unit._id);
      await order.save();

      const res = await request(app)
        .post(`/api/v1/admin/orders/${order._id.toString()}/cancel`)
        .set('Authorization', `Bearer ${orderCancellerToken}`)
        .send({ reason: 'Attempting cancellation while in failed delivery' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ORDER_IN_FLIGHT_CANNOT_BE_CANCELLED');
    });

    it('rejects cancellation with 400 when order contains RETURNED and PREPARING children, leaving records unchanged', async () => {
      const orderNum = 'THZ-TEST-ORD-NO-CANCEL-RET-PREP';
      const order = await OrderModel.create({
        orderNumber: orderNum,
        customerId: testCustomer._id,
        customerSegment: 'B2C',
        customerSnapshot: { name: 'Test Mixed Ret Prep', phone: '+919988001007', email: 'retprep@thehomez.test' },
        deliveryAddressSnapshot: testOrder1.deliveryAddressSnapshot,
        serviceAreaId: testServiceArea1._id,
        serviceAreaSnapshot: testOrder1.serviceAreaSnapshot,
        items: testOrder1.items,
        materialSubtotalPaise: 200000,
        deliveryFeePaise: 0,
        taxTotalPaise: 0,
        grandTotalPaise: 200000,
        currency: 'INR',
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: 'UPI',
        statusHistory: [{ status: ParentOrderStatus.CONFIRMED, changedBy: 'SYSTEM', timestamp: new Date() }],
        fulfilmentUnitIds: [],
      });
      registerTestFixture('Order', order._id);

      const unitReturned = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: `${orderNum}-F1`,
        parentOrderId: order._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.RETURNED,
        statusHistory: [{ status: FulfilmentStatus.RETURNED, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unitReturned._id);

      const unitPreparing = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: `${orderNum}-F2`,
        parentOrderId: order._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.PREPARING,
        statusHistory: [{ status: FulfilmentStatus.PREPARING, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unitPreparing._id);

      order.fulfilmentUnitIds.push(unitReturned._id, unitPreparing._id);
      await order.save();

      const res = await request(app)
        .post(`/api/v1/admin/orders/${order._id.toString()}/cancel`)
        .set('Authorization', `Bearer ${orderCancellerToken}`)
        .send({ reason: 'Attempting cancellation with returned unit present' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ORDER_CANNOT_BE_CANCELLED_WITH_COMPLETED_OR_RETURNED_UNITS');

      // Verify database records are completely unchanged
      const dbOrder = await OrderModel.findById(order._id);
      expect(dbOrder?.orderStatus).toBe(ParentOrderStatus.CONFIRMED);
      expect(dbOrder?.paymentStatus).toBe(PaymentStatus.PAID);

      const dbUnitA = await FulfilmentUnitModel.findById(unitReturned._id);
      expect(dbUnitA?.fulfilmentStatus).toBe(FulfilmentStatus.RETURNED);

      const dbUnitB = await FulfilmentUnitModel.findById(unitPreparing._id);
      expect(dbUnitB?.fulfilmentStatus).toBe(FulfilmentStatus.PREPARING);

      // Verify no cancellation audit log was written
      const auditLogs = await OrderAuditLogModel.find({ orderId: order._id, action: 'ORDER_CANCELLED' });
      expect(auditLogs.length).toBe(0);
    });

    it('rejects cancellation with 400 when order contains only RETURNED children, leaving payment status unchanged', async () => {
      const orderNum = 'THZ-TEST-ORD-NO-CANCEL-RET-ONLY';
      const order = await OrderModel.create({
        orderNumber: orderNum,
        customerId: testCustomer._id,
        customerSegment: 'B2C',
        customerSnapshot: { name: 'Test Ret Only', phone: '+919988001007', email: 'retonly@thehomez.test' },
        deliveryAddressSnapshot: testOrder1.deliveryAddressSnapshot,
        serviceAreaId: testServiceArea1._id,
        serviceAreaSnapshot: testOrder1.serviceAreaSnapshot,
        items: testOrder1.items,
        materialSubtotalPaise: 100000,
        deliveryFeePaise: 0,
        taxTotalPaise: 0,
        grandTotalPaise: 100000,
        currency: 'INR',
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: 'UPI',
        statusHistory: [],
        fulfilmentUnitIds: [],
      });
      registerTestFixture('Order', order._id);

      const unitReturned = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: `${orderNum}-F1`,
        parentOrderId: order._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.RETURNED,
        statusHistory: [{ status: FulfilmentStatus.RETURNED, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unitReturned._id);

      order.fulfilmentUnitIds.push(unitReturned._id);
      await order.save();

      const res = await request(app)
        .post(`/api/v1/admin/orders/${order._id.toString()}/cancel`)
        .set('Authorization', `Bearer ${orderCancellerToken}`)
        .send({ reason: 'Attempting cancellation of fully returned order' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ORDER_CANNOT_BE_CANCELLED_WITH_COMPLETED_OR_RETURNED_UNITS');

      // Verify payment status and order status are untouched
      const dbOrder = await OrderModel.findById(order._id);
      expect(dbOrder?.orderStatus).toBe(ParentOrderStatus.CONFIRMED);
      expect(dbOrder?.paymentStatus).toBe(PaymentStatus.PAID);

      const auditLogs = await OrderAuditLogModel.find({ orderId: order._id, action: 'ORDER_CANCELLED' });
      expect(auditLogs.length).toBe(0);
    });

    it('rejects cancellation with 400 when order contains DELIVERED and PENDING_ASSIGNMENT children, leaving records unchanged', async () => {
      const orderNum = 'THZ-TEST-ORD-NO-CANCEL-DEL-PEND';
      const order = await OrderModel.create({
        orderNumber: orderNum,
        customerId: testCustomer._id,
        customerSegment: 'B2C',
        customerSnapshot: { name: 'Test Del Pend', phone: '+919988001007', email: 'delpend@thehomez.test' },
        deliveryAddressSnapshot: testOrder1.deliveryAddressSnapshot,
        serviceAreaId: testServiceArea1._id,
        serviceAreaSnapshot: testOrder1.serviceAreaSnapshot,
        items: testOrder1.items,
        materialSubtotalPaise: 200000,
        deliveryFeePaise: 0,
        taxTotalPaise: 0,
        grandTotalPaise: 200000,
        currency: 'INR',
        orderStatus: ParentOrderStatus.PARTIALLY_FULFILLED,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: 'UPI',
        statusHistory: [],
        fulfilmentUnitIds: [],
      });
      registerTestFixture('Order', order._id);

      const unitDelivered = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: `${orderNum}-F1`,
        parentOrderId: order._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.DELIVERED,
        statusHistory: [{ status: FulfilmentStatus.DELIVERED, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unitDelivered._id);

      const unitPending = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: `${orderNum}-F2`,
        parentOrderId: order._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.PENDING_ASSIGNMENT,
        statusHistory: [{ status: FulfilmentStatus.PENDING_ASSIGNMENT, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unitPending._id);

      order.fulfilmentUnitIds.push(unitDelivered._id, unitPending._id);
      await order.save();

      const res = await request(app)
        .post(`/api/v1/admin/orders/${order._id.toString()}/cancel`)
        .set('Authorization', `Bearer ${orderCancellerToken}`)
        .send({ reason: 'Attempting cancellation with delivered item present' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ORDER_CANNOT_BE_CANCELLED_WITH_COMPLETED_OR_RETURNED_UNITS');

      const dbOrder = await OrderModel.findById(order._id);
      expect(dbOrder?.orderStatus).toBe(ParentOrderStatus.PARTIALLY_FULFILLED);

      const dbUnitDel = await FulfilmentUnitModel.findById(unitDelivered._id);
      expect(dbUnitDel?.fulfilmentStatus).toBe(FulfilmentStatus.DELIVERED);

      const dbUnitPend = await FulfilmentUnitModel.findById(unitPending._id);
      expect(dbUnitPend?.fulfilmentStatus).toBe(FulfilmentStatus.PENDING_ASSIGNMENT);

      const auditLogs = await OrderAuditLogModel.find({ orderId: order._id, action: 'ORDER_CANCELLED' });
      expect(auditLogs.length).toBe(0);
    });

    it('rejects cancellation with 400 when order contains DELIVERED and CANCELLED children, leaving records unchanged', async () => {
      const orderNum = 'THZ-TEST-ORD-NO-CANCEL-DEL-CAN';
      const order = await OrderModel.create({
        orderNumber: orderNum,
        customerId: testCustomer._id,
        customerSegment: 'B2C',
        customerSnapshot: { name: 'Test Del Can', phone: '+919988001007', email: 'delcan@thehomez.test' },
        deliveryAddressSnapshot: testOrder1.deliveryAddressSnapshot,
        serviceAreaId: testServiceArea1._id,
        serviceAreaSnapshot: testOrder1.serviceAreaSnapshot,
        items: testOrder1.items,
        materialSubtotalPaise: 200000,
        deliveryFeePaise: 0,
        taxTotalPaise: 0,
        grandTotalPaise: 200000,
        currency: 'INR',
        orderStatus: ParentOrderStatus.PARTIALLY_FULFILLED,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: 'UPI',
        statusHistory: [],
        fulfilmentUnitIds: [],
      });
      registerTestFixture('Order', order._id);

      const unitDelivered = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: `${orderNum}-F1`,
        parentOrderId: order._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.DELIVERED,
        statusHistory: [{ status: FulfilmentStatus.DELIVERED, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unitDelivered._id);

      const unitCancelled = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: `${orderNum}-F2`,
        parentOrderId: order._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.CANCELLED,
        statusHistory: [{ status: FulfilmentStatus.CANCELLED, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unitCancelled._id);

      order.fulfilmentUnitIds.push(unitDelivered._id, unitCancelled._id);
      await order.save();

      const res = await request(app)
        .post(`/api/v1/admin/orders/${order._id.toString()}/cancel`)
        .set('Authorization', `Bearer ${orderCancellerToken}`)
        .send({ reason: 'Attempting cancellation with delivered and cancelled items' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ORDER_CANNOT_BE_CANCELLED_WITH_COMPLETED_OR_RETURNED_UNITS');

      const dbOrder = await OrderModel.findById(order._id);
      expect(dbOrder?.orderStatus).toBe(ParentOrderStatus.PARTIALLY_FULFILLED);

      const dbUnitDel = await FulfilmentUnitModel.findById(unitDelivered._id);
      expect(dbUnitDel?.fulfilmentStatus).toBe(FulfilmentStatus.DELIVERED);

      const dbUnitCan = await FulfilmentUnitModel.findById(unitCancelled._id);
      expect(dbUnitCan?.fulfilmentStatus).toBe(FulfilmentStatus.CANCELLED);

      const auditLogs = await OrderAuditLogModel.find({ orderId: order._id, action: 'ORDER_CANCELLED' });
      expect(auditLogs.length).toBe(0);
    });

    it('rejects cancellation via transactional guard if child unit becomes DELIVERED while cancellation is in-flight', async () => {
      const orderNum = 'THZ-TEST-ORD-TXN-RACE-DEL';
      const order = await OrderModel.create({
        orderNumber: orderNum,
        customerId: testCustomer._id,
        customerSegment: 'B2C',
        customerSnapshot: { name: 'Test Txn Race Del', phone: '+919988001007', email: 'racedel@thehomez.test' },
        deliveryAddressSnapshot: testOrder1.deliveryAddressSnapshot,
        serviceAreaId: testServiceArea1._id,
        serviceAreaSnapshot: testOrder1.serviceAreaSnapshot,
        items: testOrder1.items,
        materialSubtotalPaise: 100000,
        deliveryFeePaise: 0,
        taxTotalPaise: 0,
        grandTotalPaise: 100000,
        currency: 'INR',
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: 'UPI',
        statusHistory: [],
        fulfilmentUnitIds: [],
      });
      registerTestFixture('Order', order._id);

      const unit = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: `${orderNum}-F1`,
        parentOrderId: order._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.PREPARING,
        statusHistory: [{ status: FulfilmentStatus.PREPARING, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unit._id);
      order.fulfilmentUnitIds.push(unit._id);
      await order.save();

      // Spy on FulfilmentUnitModel.find: let pre-check see PREPARING, then simulate external delivery update before transaction runs
      const originalFind = FulfilmentUnitModel.find.bind(FulfilmentUnitModel);
      let callCount = 0;
      const findSpy = vi.spyOn(FulfilmentUnitModel, 'find').mockImplementation((...args: any[]) => {
        callCount++;
        // On 1st call (pre-transaction check), mutate unit in DB to DELIVERED to simulate concurrent delivery
        if (callCount === 1) {
          const query = originalFind(...args);
          // Trigger async update in DB
          unit.fulfilmentStatus = FulfilmentStatus.DELIVERED;
          unit.save();
          return query;
        }
        return originalFind(...args);
      });

      try {
        const res = await request(app)
          .post(`/api/v1/admin/orders/${order._id.toString()}/cancel`)
          .set('Authorization', `Bearer ${orderCancellerToken}`)
          .send({ reason: 'Attempting cancellation during concurrent delivery' });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('ORDER_CANNOT_BE_CANCELLED_WITH_COMPLETED_OR_RETURNED_UNITS');

        // Verify parent order and payment status were not modified
        const dbOrder = await OrderModel.findById(order._id);
        expect(dbOrder?.orderStatus).toBe(ParentOrderStatus.CONFIRMED);
        expect(dbOrder?.paymentStatus).toBe(PaymentStatus.PAID);

        // Verify no successful cancellation audit log was created
        const auditLogs = await OrderAuditLogModel.find({ orderId: order._id, action: 'ORDER_CANCELLED' });
        expect(auditLogs.length).toBe(0);
      } finally {
        findSpy.mockRestore();
      }
    });

    it('rejects cancellation via transactional guard if child unit becomes RETURNED while cancellation is in-flight', async () => {
      const orderNum = 'THZ-TEST-ORD-TXN-RACE-RET';
      const order = await OrderModel.create({
        orderNumber: orderNum,
        customerId: testCustomer._id,
        customerSegment: 'B2C',
        customerSnapshot: { name: 'Test Txn Race Ret', phone: '+919988001007', email: 'raceret@thehomez.test' },
        deliveryAddressSnapshot: testOrder1.deliveryAddressSnapshot,
        serviceAreaId: testServiceArea1._id,
        serviceAreaSnapshot: testOrder1.serviceAreaSnapshot,
        items: testOrder1.items,
        materialSubtotalPaise: 100000,
        deliveryFeePaise: 0,
        taxTotalPaise: 0,
        grandTotalPaise: 100000,
        currency: 'INR',
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: 'UPI',
        statusHistory: [],
        fulfilmentUnitIds: [],
      });
      registerTestFixture('Order', order._id);

      const unit = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: `${orderNum}-F1`,
        parentOrderId: order._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.PREPARING,
        statusHistory: [{ status: FulfilmentStatus.PREPARING, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unit._id);
      order.fulfilmentUnitIds.push(unit._id);
      await order.save();

      const originalFind = FulfilmentUnitModel.find.bind(FulfilmentUnitModel);
      let callCount = 0;
      const findSpy = vi.spyOn(FulfilmentUnitModel, 'find').mockImplementation((...args: any[]) => {
        callCount++;
        if (callCount === 1) {
          const query = originalFind(...args);
          unit.fulfilmentStatus = FulfilmentStatus.RETURNED;
          unit.save();
          return query;
        }
        return originalFind(...args);
      });

      try {
        const res = await request(app)
          .post(`/api/v1/admin/orders/${order._id.toString()}/cancel`)
          .set('Authorization', `Bearer ${orderCancellerToken}`)
          .send({ reason: 'Attempting cancellation during concurrent return' });

        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('ORDER_CANNOT_BE_CANCELLED_WITH_COMPLETED_OR_RETURNED_UNITS');

        const dbOrder = await OrderModel.findById(order._id);
        expect(dbOrder?.orderStatus).toBe(ParentOrderStatus.CONFIRMED);
        expect(dbOrder?.paymentStatus).toBe(PaymentStatus.PAID);

        const auditLogs = await OrderAuditLogModel.find({ orderId: order._id, action: 'ORDER_CANCELLED' });
        expect(auditLogs.length).toBe(0);
      } finally {
        findSpy.mockRestore();
      }
    });
  });

  describe('5. Sub-order Partner Reassignment (PATCH /api/v1/admin/orders/fulfilment-units/:fulfilmentUnitId/reassign)', () => {
    it('rejects reassignment without ORDER_REASSIGN permission with 403', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/reassign`)
        .set('Authorization', `Bearer ${orderReaderToken}`)
        .send({
          newPartnerId: testPartnerA._id.toString(),
          reason: 'Initial partner has vehicle breakdown',
        });

      expect(res.status).toBe(403);
    });

    it('rejects reassignment to the same partner with 400', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/reassign`)
        .set('Authorization', `Bearer ${orderReassignerToken}`)
        .send({
          newPartnerId: testPartnerB._id.toString(), // Current partner of unit 2
          reason: 'Switching to same merchant facility',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('SAME_PARTNER_ASSIGNMENT');
    });

    it('rejects reassignment to a suspended partner with 400', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/reassign`)
        .set('Authorization', `Bearer ${orderReassignerToken}`)
        .send({
          newPartnerId: testPartnerInactive._id.toString(),
          reason: 'Switching to inactive merchant',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('PARTNER_NOT_ELIGIBLE');
    });

    it('successfully reassigns sub-order to an eligible active partner covering the service area', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/reassign`)
        .set('Authorization', `Bearer ${orderReassignerToken}`)
        .send({
          newPartnerId: testPartnerA._id.toString(),
          reason: 'Original partner reported transport breakdown; rerouted to nearby Apex Yard',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const updatedUnit = res.body.data.fulfilmentUnits.find(
        (u: any) => u.id === testFulfilmentUnit2._id.toString(),
      );
      expect(updatedUnit.partnerId).toBe(testPartnerA._id.toString());
      expect(updatedUnit.partnerBusinessName).toBe('Apex Building Supplies Yard');
      expect(updatedUnit.fulfilmentStatus).toBe(FulfilmentStatus.ASSIGNED);

      // Verify audit log
      const reassignLog = res.body.data.auditLogs.find((l: any) => l.action === 'PARTNER_REASSIGNED');
      expect(reassignLog).toBeDefined();
    });

    it('rejects reassignment of an in-flight DISPATCHED sub-order with 400', async () => {
      const orderReassignTest = await OrderModel.create({
        orderNumber: 'THZ-TEST-ORD-REASSIGN-1',
        customerId: testCustomer._id,
        customerSegment: 'B2C',
        customerSnapshot: testOrder1.customerSnapshot,
        deliveryAddressSnapshot: testOrder1.deliveryAddressSnapshot,
        serviceAreaId: testServiceArea1._id,
        serviceAreaSnapshot: testOrder1.serviceAreaSnapshot,
        items: testOrder1.items,
        materialSubtotalPaise: 100000,
        deliveryFeePaise: 0,
        taxTotalPaise: 0,
        grandTotalPaise: 100000,
        currency: 'INR',
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: 'UPI',
        statusHistory: [],
        fulfilmentUnitIds: [],
      });
      registerTestFixture('Order', orderReassignTest._id);

      const unitDispatched = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: 'THZ-TEST-ORD-REASSIGN-DISP',
        parentOrderId: orderReassignTest._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.DISPATCHED,
        statusHistory: [{ status: FulfilmentStatus.DISPATCHED, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unitDispatched._id);

      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${unitDispatched._id.toString()}/reassign`)
        .set('Authorization', `Bearer ${orderReassignerToken}`)
        .send({
          newPartnerId: testPartnerB._id.toString(),
          reason: 'Attempting to reassign in-flight dispatch',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('FULFILMENT_UNIT_CANNOT_BE_REASSIGNED');
    });

    it('rejects reassignment of a sub-order in FAILED_DELIVERY status with 400', async () => {
      const orderReassignFail = await OrderModel.create({
        orderNumber: 'THZ-TEST-ORD-REASSIGN-2',
        customerId: testCustomer._id,
        customerSegment: 'B2C',
        customerSnapshot: testOrder1.customerSnapshot,
        deliveryAddressSnapshot: testOrder1.deliveryAddressSnapshot,
        serviceAreaId: testServiceArea1._id,
        serviceAreaSnapshot: testOrder1.serviceAreaSnapshot,
        items: testOrder1.items,
        materialSubtotalPaise: 100000,
        deliveryFeePaise: 0,
        taxTotalPaise: 0,
        grandTotalPaise: 100000,
        currency: 'INR',
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: 'UPI',
        statusHistory: [],
        fulfilmentUnitIds: [],
      });
      registerTestFixture('Order', orderReassignFail._id);

      const unitFailed = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: 'THZ-TEST-ORD-REASSIGN-FAIL',
        parentOrderId: orderReassignFail._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.FAILED_DELIVERY,
        statusHistory: [{ status: FulfilmentStatus.FAILED_DELIVERY, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unitFailed._id);

      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${unitFailed._id.toString()}/reassign`)
        .set('Authorization', `Bearer ${orderReassignerToken}`)
        .send({
          newPartnerId: testPartnerB._id.toString(),
          reason: 'Attempting to reassign post-failed delivery without return',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('FULFILMENT_UNIT_CANNOT_BE_REASSIGNED');
    });
  });

  describe('6. Fulfilment Status Lifecycle Progression (PATCH /api/v1/admin/orders/fulfilment-units/:fulfilmentUnitId/status)', () => {
    it('rejects status update without FULFILMENT_UPDATE permission with 403', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/status`)
        .set('Authorization', `Bearer ${orderReaderToken}`)
        .send({
          status: FulfilmentStatus.ACCEPTED,
          reason: 'Partner confirmed inventory available',
        });

      expect(res.status).toBe(403);
    });

    it('rejects invalid status jump not permitted by architecture state machine with 400', async () => {
      // testFulfilmentUnit2 is currently in ASSIGNED status (reassigned above)
      // Attempting to jump directly from ASSIGNED to DELIVERED
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.DELIVERED,
          reason: 'Skipping intermediate lifecycle states',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_FULFILMENT_STATUS_TRANSITION');
    });

    it('progresses sub-order from ASSIGNED to ACCEPTED status and records audit log', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.ACCEPTED,
          reason: 'Yard manager accepted sub-order within SLA window',
        });

      expect(res.status).toBe(200);
      const unit = res.body.data.fulfilmentUnits.find((u: any) => u.id === testFulfilmentUnit2._id.toString());
      expect(unit.fulfilmentStatus).toBe(FulfilmentStatus.ACCEPTED);
    });

    it('progresses sub-order from ACCEPTED to PREPARING status and records audit log', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.PREPARING,
          reason: 'Materials weighed and loading onto flatbed truck',
        });

      expect(res.status).toBe(200);
      const unit = res.body.data.fulfilmentUnits.find((u: any) => u.id === testFulfilmentUnit2._id.toString());
      expect(unit.fulfilmentStatus).toBe(FulfilmentStatus.PREPARING);
    });

    it('progresses sub-order from PREPARING to READY_FOR_DISPATCH status', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.READY_FOR_DISPATCH,
          reason: 'Materials packaged, strapped and delivery challan generated',
        });

      expect(res.status).toBe(200);
      const unit = res.body.data.fulfilmentUnits.find((u: any) => u.id === testFulfilmentUnit2._id.toString());
      expect(unit.fulfilmentStatus).toBe(FulfilmentStatus.READY_FOR_DISPATCH);
    });

    it('progresses sub-order from READY_FOR_DISPATCH to DISPATCHED status and parent order automatically updates to PARTIALLY_FULFILLED', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.DISPATCHED,
          reason: 'Vehicle KA-01-AB-1234 departed yard with delivery challan',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.orderStatus).toBe(ParentOrderStatus.PARTIALLY_FULFILLED);

      const unit = res.body.data.fulfilmentUnits.find((u: any) => u.id === testFulfilmentUnit2._id.toString());
      expect(unit.fulfilmentStatus).toBe(FulfilmentStatus.DISPATCHED);
    });

    it('progresses sub-order from DISPATCHED to FAILED_DELIVERY status on site access obstruction', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.FAILED_DELIVERY,
          reason: 'Site access road blocked by construction barricades; customer unavailable',
        });

      expect(res.status).toBe(200);
      const unit = res.body.data.fulfilmentUnits.find((u: any) => u.id === testFulfilmentUnit2._id.toString());
      expect(unit.fulfilmentStatus).toBe(FulfilmentStatus.FAILED_DELIVERY);
    });

    it('successfully retries from FAILED_DELIVERY back to READY_FOR_DISPATCH status', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.READY_FOR_DISPATCH,
          reason: 'Customer cleared access road; delivery re-attempt scheduled for afternoon slot',
        });

      expect(res.status).toBe(200);
      const unit = res.body.data.fulfilmentUnits.find((u: any) => u.id === testFulfilmentUnit2._id.toString());
      expect(unit.fulfilmentStatus).toBe(FulfilmentStatus.READY_FOR_DISPATCH);
    });

    it('progresses sub-order from READY_FOR_DISPATCH back to DISPATCHED status', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.DISPATCHED,
          reason: 'Vehicle dispatched for re-attempt delivery',
        });

      expect(res.status).toBe(200);
      const unit = res.body.data.fulfilmentUnits.find((u: any) => u.id === testFulfilmentUnit2._id.toString());
      expect(unit.fulfilmentStatus).toBe(FulfilmentStatus.DISPATCHED);
    });

    it('progresses sub-order to DELIVERED status and parent order automatically updates to FULFILLED', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.DELIVERED,
          reason: 'Site supervisor verified goods and provided delivery handover OTP',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.orderStatus).toBe(ParentOrderStatus.FULFILLED);

      const unit = res.body.data.fulfilmentUnits.find((u: any) => u.id === testFulfilmentUnit2._id.toString());
      expect(unit.fulfilmentStatus).toBe(FulfilmentStatus.DELIVERED);
    });

    it('rejects further status updates on a DELIVERED terminal sub-order with 400', async () => {
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit2._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.PREPARING,
          reason: 'Attempting invalid reverse transition from terminal delivered',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('TERMINAL_STATUS_CANNOT_BE_CHANGED');
    });

    it('rejects further status updates on a CANCELLED terminal sub-order with 400', async () => {
      // testFulfilmentUnit1 was cancelled in Section 4
      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${testFulfilmentUnit1._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.ASSIGNED,
          reason: 'Attempting transition on cancelled unit',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('TERMINAL_STATUS_CANNOT_BE_CHANGED');
    });

    it('rejects further status updates on a RETURNED terminal sub-order with 400', async () => {
      const unitReturned = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: 'THZ-TEST-ORD-TERM-RETURNED',
        parentOrderId: testOrder1._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder2.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.RETURNED,
        statusHistory: [{ status: FulfilmentStatus.RETURNED, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unitReturned._id);

      const res = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${unitReturned._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.READY_FOR_DISPATCH,
          reason: 'Attempting re-dispatch on returned inventory',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('TERMINAL_STATUS_CANNOT_BE_CHANGED');
    });

    it('preserves PARTIALLY_FULFILLED intermediate state on mixed multi-unit order without inventing terminal outcome', async () => {
      const orderNum = 'THZ-TEST-ORD-MIXED-1';
      const order = await OrderModel.create({
        orderNumber: orderNum,
        customerId: testCustomer._id,
        customerSegment: 'B2C',
        customerSnapshot: { name: 'Test Mixed Order', phone: '+919988001007', email: 'mixed@thehomez.test' },
        deliveryAddressSnapshot: testOrder1.deliveryAddressSnapshot,
        serviceAreaId: testServiceArea1._id,
        serviceAreaSnapshot: testOrder1.serviceAreaSnapshot,
        items: testOrder1.items,
        materialSubtotalPaise: 200000,
        deliveryFeePaise: 0,
        taxTotalPaise: 0,
        grandTotalPaise: 200000,
        currency: 'INR',
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: 'UPI',
        statusHistory: [],
        fulfilmentUnitIds: [],
      });
      registerTestFixture('Order', order._id);

      const unit1 = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: `${orderNum}-F1`,
        parentOrderId: order._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.READY_FOR_DISPATCH,
        statusHistory: [{ status: FulfilmentStatus.READY_FOR_DISPATCH, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unit1._id);

      const unit2 = await FulfilmentUnitModel.create({
        fulfilmentUnitNumber: `${orderNum}-F2`,
        parentOrderId: order._id,
        partnerId: testPartnerA._id,
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
        items: testOrder1.items,
        subtotalPaise: 100000,
        deliveryFeePaise: 0,
        totalPaise: 100000,
        fulfilmentStatus: FulfilmentStatus.PENDING_ASSIGNMENT,
        statusHistory: [{ status: FulfilmentStatus.PENDING_ASSIGNMENT, changedBy: 'SYSTEM', timestamp: new Date() }],
      });
      registerTestFixture('FulfilmentUnit', unit2._id);

      order.fulfilmentUnitIds.push(unit1._id, unit2._id);
      await order.save();

      // Progress unit1 to DISPATCHED -> parent becomes PARTIALLY_FULFILLED
      await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${unit1._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.DISPATCHED,
          reason: 'Dispatched unit 1',
        });

      // Progress unit1 to DELIVERED
      await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${unit1._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.DELIVERED,
          reason: 'Delivered unit 1 successfully',
        });

      // Now cancel unit2 directly
      const resCancel = await request(app)
        .patch(`/api/v1/admin/orders/fulfilment-units/${unit2._id.toString()}/status`)
        .set('Authorization', `Bearer ${fulfilmentUpdaterToken}`)
        .send({
          status: FulfilmentStatus.CANCELLED,
          reason: 'Unit 2 cancelled due to stock unavailability',
        });

      expect(resCancel.status).toBe(200);
      // Because unit 1 is DELIVERED and unit 2 is CANCELLED, parent order remains safely in PARTIALLY_FULFILLED
      // and does NOT invent a terminal outcome
      expect(resCancel.body.data.orderStatus).toBe(ParentOrderStatus.PARTIALLY_FULFILLED);
    });
  });
});
