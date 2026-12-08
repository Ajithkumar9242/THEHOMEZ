import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Application } from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import {
  CUSTOMER_ORDER_ERROR_CODES,
  DeliveryMode,
  FulfilmentStatus,
  ParentOrderStatus,
  PaymentStatus,
  UserStatus,
  UserType,
} from '@thehomez/shared-types';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/database.js';
import { UserModel, type IUserDocument } from '../src/models/user.model.js';
import { PartnerModel } from '../src/models/partner.model.js';
import { OrderModel } from '../src/models/order.model.js';
import { FulfilmentUnitModel } from '../src/models/fulfilment-unit.model.js';
import { TokenService } from '../src/services/token/token.service.js';

describe('Phase 2.3: Customer Order History & Tracking (Backend)', () => {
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
  const createdOrderIds: mongoose.Types.ObjectId[] = [];
  const createdUnitIds: mongoose.Types.ObjectId[] = [];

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

    const partner1 = await PartnerModel.create({
      businessName: 'Sri Sai Steel & Cement',
      phone: '+919677790001',
      serviceAreaIds: [],
      status: 'ACTIVE',
    });
    createdPartnerIds.push(partner1._id);

    const partner2 = await PartnerModel.create({
      businessName: 'Deccan Aggregates Hub',
      phone: '+919677790002',
      serviceAreaIds: [],
      status: 'ACTIVE',
    });
    createdPartnerIds.push(partner2._id);

    customerA = await UserModel.create({
      phone: '+919677700001',
      userType: UserType.CUSTOMER,
      status: UserStatus.ACTIVE,
      roles: [],
      metadata: { name: 'Customer A' },
    });
    createdUserIds.push(customerA._id);

    customerB = await UserModel.create({
      phone: '+919677700002',
      userType: UserType.CUSTOMER,
      status: UserStatus.ACTIVE,
      roles: [],
      metadata: { name: 'Customer B' },
    });
    createdUserIds.push(customerB._id);

    suspendedCustomer = await UserModel.create({
      phone: '+919677700003',
      userType: UserType.CUSTOMER,
      status: UserStatus.SUSPENDED,
      roles: [],
    });
    createdUserIds.push(suspendedCustomer._id);

    partnerUser = await UserModel.create({
      phone: '+919677700005',
      userType: UserType.PARTNER,
      status: UserStatus.ACTIVE,
      partnerId: partner1._id,
      roles: [],
    });
    createdUserIds.push(partnerUser._id);

    staffUser = await UserModel.create({
      phone: '+919677700006',
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: [],
    });
    createdUserIds.push(staffUser._id);

    tokenA = tokenService.signAccessToken(customerA);
    tokenB = tokenService.signAccessToken(customerB);
    suspendedToken = tokenService.signAccessToken(suspendedCustomer);
    partnerToken = tokenService.signAccessToken(partnerUser);
    const staffTokens = await tokenService.generateTokenPair(staffUser);
    staffToken = staffTokens.accessToken;

    const serviceAreaId = new mongoose.Types.ObjectId();
    const productId1 = new mongoose.Types.ObjectId();
    const productId2 = new mongoose.Types.ObjectId();

    // Order 1 for Customer A: multi-unit partially fulfilled order
    const orderA1 = await OrderModel.create({
      orderNumber: 'THZ-2026-1001',
      customerId: customerA._id,
      customerSegment: 'B2C',
      customerSnapshot: { name: 'Customer A', phone: '+919677700001' },
      deliveryAddressSnapshot: {
        addressId: 'addr-internal-1',
        label: 'Site Alpha',
        recipientName: 'Ramesh Site Supervisor',
        phone: '+919888811111',
        streetAddress: 'Plot 14, Financial District',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500032',
        heavyVehicleAccessInstructions: '12-wheeler entry allowed after 8 AM',
      },
      serviceAreaId,
      serviceAreaSnapshot: {
        code: 'HYD-WEST',
        name: 'Hyderabad West Hub',
        city: 'Hyderabad',
        state: 'Telangana',
      },
      items: [
        {
          productId: productId1,
          sku: 'CEM-OPC-53',
          title: 'OPC 53 Grade Cement',
          brand: 'UltraTech',
          unitCode: 'BAG',
          quantityPrecision: 0,
          quantity: '50',
          unitPricePaise: 38000,
          lineSubtotalPaise: 1900000,
          taxRatePercentage: 28,
          taxPaise: 532000,
        },
        {
          productId: productId2,
          sku: 'AGG-20MM',
          title: '20mm Crushed Stone Aggregate',
          brand: 'Deccan',
          unitCode: 'MT',
          quantityPrecision: 2,
          quantity: '10.00',
          unitPricePaise: 95000,
          lineSubtotalPaise: 950000,
          taxRatePercentage: 5,
          taxPaise: 47500,
        },
      ],
      materialSubtotalPaise: 2850000,
      deliveryFeePaise: 150000,
      taxTotalPaise: 579500,
      grandTotalPaise: 3579500,
      currency: 'INR',
      orderStatus: ParentOrderStatus.PARTIALLY_FULFILLED,
      paymentStatus: PaymentStatus.PAID,
      paymentMethod: 'ONLINE',
      paymentDetails: {
        gateway: 'RAZORPAY',
        gatewayOrderId: 'rzp_order_secret_123',
        gatewayPaymentId: 'pay_secret_456',
        amountPaise: 3579500,
        status: PaymentStatus.PAID,
        paidAt: new Date('2026-12-01T09:00:00.000Z'),
      },
      statusHistory: [
        {
          status: ParentOrderStatus.CONFIRMED,
          changedBy: 'admin@internal.thehomez.in',
          timestamp: new Date('2026-12-01T09:01:00.000Z'),
          reason: 'Payment verified',
        },
        {
          status: ParentOrderStatus.PARTIALLY_FULFILLED,
          changedBy: 'system',
          timestamp: new Date('2026-12-01T14:00:00.000Z'),
        },
      ],
    });
    createdOrderIds.push(orderA1._id);

    const unit1 = await FulfilmentUnitModel.create({
      fulfilmentUnitNumber: 'THZ-2026-1001-FU1',
      parentOrderId: orderA1._id,
      partnerId: partner1._id,
      deliveryMode: DeliveryMode.PARTNER_MANAGED,
      items: [orderA1.items[0]],
      subtotalPaise: 1900000,
      deliveryFeePaise: 75000,
      totalPaise: 1975000,
      fulfilmentStatus: FulfilmentStatus.DELIVERED,
      reassignedFromPartnerId: partner2._id,
      reassignmentReason: 'Internal capacity rebalance',
      statusHistory: [
        {
          status: FulfilmentStatus.ASSIGNED,
          changedBy: 'ops@internal.thehomez.in',
          timestamp: new Date('2026-12-01T09:15:00.000Z'),
        },
        {
          status: FulfilmentStatus.DELIVERED,
          changedBy: 'partner-ops',
          timestamp: new Date('2026-12-01T14:00:00.000Z'),
        },
      ],
    });
    createdUnitIds.push(unit1._id);

    const unit2 = await FulfilmentUnitModel.create({
      fulfilmentUnitNumber: 'THZ-2026-1001-FU2',
      parentOrderId: orderA1._id,
      partnerId: partner2._id,
      deliveryMode: DeliveryMode.PLATFORM_MANAGED,
      items: [orderA1.items[1]],
      subtotalPaise: 950000,
      deliveryFeePaise: 75000,
      totalPaise: 1025000,
      fulfilmentStatus: FulfilmentStatus.DISPATCHED,
      statusHistory: [
        {
          status: FulfilmentStatus.DISPATCHED,
          changedBy: 'logistics@internal.thehomez.in',
          timestamp: new Date('2026-12-02T08:00:00.000Z'),
        },
      ],
    });
    createdUnitIds.push(unit2._id);

    await OrderModel.updateOne(
      { _id: orderA1._id },
      { $set: { fulfilmentUnitIds: [unit1._id, unit2._id] } },
    );

    // Order 2 for Customer A: confirmed order with incomplete tracking (0 units yet)
    const orderA2 = await OrderModel.create({
      orderNumber: 'THZ-2026-1002',
      customerId: customerA._id,
      customerSegment: 'B2C',
      customerSnapshot: { name: 'Customer A', phone: '+919677700001' },
      deliveryAddressSnapshot: {
        addressId: 'addr-internal-1',
        label: 'Site Alpha',
        recipientName: 'Ramesh Site Supervisor',
        phone: '+919888811111',
        streetAddress: 'Plot 14, Financial District',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500032',
      },
      serviceAreaId,
      serviceAreaSnapshot: {
        code: 'HYD-WEST',
        name: 'Hyderabad West Hub',
        city: 'Hyderabad',
        state: 'Telangana',
      },
      items: [orderA1.items[0]],
      materialSubtotalPaise: 1900000,
      deliveryFeePaise: 0,
      taxTotalPaise: 532000,
      grandTotalPaise: 2432000,
      currency: 'INR',
      orderStatus: ParentOrderStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PENDING,
      statusHistory: [],
    });
    createdOrderIds.push(orderA2._id);

    // Order for Customer B (isolation target)
    const orderB1 = await OrderModel.create({
      orderNumber: 'THZ-2026-2001',
      customerId: customerB._id,
      customerSegment: 'B2B',
      customerSnapshot: { name: 'Customer B', phone: '+919677700002' },
      deliveryAddressSnapshot: {
        addressId: 'addr-internal-b',
        label: 'Site Beta',
        recipientName: 'Customer B',
        phone: '+919677700002',
        streetAddress: 'Plot 99, Gachibowli',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500032',
      },
      serviceAreaId,
      serviceAreaSnapshot: {
        code: 'HYD-WEST',
        name: 'Hyderabad West Hub',
        city: 'Hyderabad',
        state: 'Telangana',
      },
      items: [orderA1.items[0]],
      materialSubtotalPaise: 1900000,
      deliveryFeePaise: 0,
      taxTotalPaise: 532000,
      grandTotalPaise: 2432000,
      currency: 'INR',
      orderStatus: ParentOrderStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
    });
    createdOrderIds.push(orderB1._id);
  });

  afterAll(async () => {
    if (!isDbConnected) return;
    if (createdUnitIds.length > 0) {
      await FulfilmentUnitModel.deleteMany({ _id: { $in: createdUnitIds } });
    }
    if (createdOrderIds.length > 0) {
      await OrderModel.deleteMany({ _id: { $in: createdOrderIds } });
    }
    if (createdUserIds.length > 0) {
      await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    }
    if (createdPartnerIds.length > 0) {
      await PartnerModel.deleteMany({ _id: { $in: createdPartnerIds } });
    }
    await disconnectDatabase();
  });

  it('lists only the authenticated customer orders with pagination and status filtering', async () => {
    if (!isDbConnected) return;

    const page1 = await request(app)
      .get('/api/v1/customer/orders?page=1&limit=1')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(page1.status).toBe(200);
    expect(page1.body.data.total).toBe(2);
    expect(page1.body.data.totalPages).toBe(2);
    expect(page1.body.data.hasNextPage).toBe(true);
    expect(page1.body.data.items).toHaveLength(1);
    expect(page1.body.data.items[0].orderNumber).toBe('THZ-2026-1002');
    expect(page1.body.data.items[0].customerId).toBeUndefined();

    const filtered = await request(app)
      .get(`/api/v1/customer/orders?status=${ParentOrderStatus.PARTIALLY_FULFILLED}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(filtered.status).toBe(200);
    expect(filtered.body.data.total).toBe(1);
    expect(filtered.body.data.items[0].orderNumber).toBe('THZ-2026-1001');
    expect(filtered.body.data.items[0].fulfilmentUnitCount).toBe(2);
    expect(filtered.body.data.items[0].fulfilmentStatuses).toEqual([
      FulfilmentStatus.DELIVERED,
      FulfilmentStatus.DISPATCHED,
    ]);
  });

  it('returns multi-unit order details with safe partner names and strips internal operational fields', async () => {
    if (!isDbConnected) return;

    const res = await request(app)
      .get('/api/v1/customer/orders/thz-2026-1001')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    const detail = res.body.data;
    expect(detail.orderNumber).toBe('THZ-2026-1001');
    expect(detail.grandTotalPaise).toBe(3579500);
    expect(detail.serviceArea).toEqual({
      name: 'Hyderabad West Hub',
      city: 'Hyderabad',
      state: 'Telangana',
    });
    expect(detail.fulfilmentUnits).toHaveLength(2);
    expect(detail.fulfilmentUnits[0].partnerDisplayName).toBe('Sri Sai Steel & Cement');
    expect(detail.fulfilmentUnits[1].partnerDisplayName).toBe('Deccan Aggregates Hub');

    // Strip internal IDs, staff emails, gateway secrets, and reassignment internals
    const serialized = JSON.stringify(detail);
    expect(serialized).not.toContain('rzp_order_secret_123');
    expect(serialized).not.toContain('pay_secret_456');
    expect(serialized).not.toContain('admin@internal.thehomez.in');
    expect(serialized).not.toContain('Internal capacity rebalance');
    expect(serialized).not.toContain('addr-internal-1');
    expect(detail.customerId).toBeUndefined();
    expect(detail.fulfilmentUnits[0].partnerId).toBeUndefined();
    expect(detail.fulfilmentUnits[0].id).toBeUndefined();
  });

  it('handles orders with incomplete tracking data (0 fulfilment units, empty status history)', async () => {
    if (!isDbConnected) return;

    const res = await request(app)
      .get('/api/v1/customer/orders/THZ-2026-1002')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.body.data.orderStatus).toBe(ParentOrderStatus.CONFIRMED);
    expect(res.body.data.fulfilmentUnits).toEqual([]);
    expect(res.body.data.statusHistory).toEqual([]);
  });

  it('prevents cross-customer order access, rejects invalid order numbers, and handles missing orders', async () => {
    if (!isDbConnected) return;

    // Customer A trying to view Customer B's order -> 404 without leaking existence
    const crossCustomer = await request(app)
      .get('/api/v1/customer/orders/THZ-2026-2001')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(crossCustomer.status).toBe(404);
    expect(crossCustomer.body.error.code).toBe(CUSTOMER_ORDER_ERROR_CODES.ORDER_NOT_FOUND);

    // Nonexistent order -> 404
    const missing = await request(app)
      .get('/api/v1/customer/orders/THZ-9999-9999')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe(CUSTOMER_ORDER_ERROR_CODES.ORDER_NOT_FOUND);

    // Invalid order number format -> 400 VALIDATION_ERROR
    const invalid = await request(app)
      .get('/api/v1/customer/orders/bad$order!')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(invalid.status).toBe(400);
  });

  it('enforces auth, customer-only guard, anti-IDOR spoofing, and read-only endpoints', async () => {
    if (!isDbConnected) return;

    const unauth = await request(app).get('/api/v1/customer/orders');
    expect(unauth.status).toBe(401);

    const suspended = await request(app)
      .get('/api/v1/customer/orders')
      .set('Authorization', `Bearer ${suspendedToken}`);
    expect(suspended.status).toBe(401);

    const partner = await request(app)
      .get('/api/v1/customer/orders')
      .set('Authorization', `Bearer ${partnerToken}`);
    expect(partner.status).toBe(403);

    const staff = await request(app)
      .get('/api/v1/customer/orders')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staff.status).toBe(403);

    const spoof = await request(app)
      .get(`/api/v1/customer/orders?customerId=${customerB._id.toString()}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(spoof.status).toBe(403);
    expect(spoof.body.error.code).toBe('CUSTOMER_IDENTITY_MISMATCH');

    const writeAttempt = await request(app)
      .post('/api/v1/customer/orders')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(writeAttempt.status).toBe(404);
  });
});
