import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import type { Application } from 'express';
import { Types } from 'mongoose';
import {
  DeliveryMode,
  FulfilmentStatus,
  ParentOrderStatus,
  PaymentStatus,
  PermissionCode,
  UserStatus,
  UserType,
} from '@thehomez/shared-types';
import { createApp } from '../src/app.js';
import { connectDatabase } from '../src/database/database.js';
import { registerTestFixture } from '../src/database/test-guard.js';
import { TokenService } from '../src/services/token/token.service.js';
import { UserModel } from '../src/models/user.model.js';
import { RoleModel } from '../src/models/role.model.js';
import { PartnerModel } from '../src/models/partner.model.js';
import { ProductModel } from '../src/models/product.model.js';
import { OrderModel } from '../src/models/order.model.js';
import { FulfilmentUnitModel } from '../src/models/fulfilment-unit.model.js';
import {
  cleanupStaffTestSessions,
  createStaffTestSession,
} from './helpers/staff-test-session.js';

describe('Admin Reports & Analytics API (FR-REP-001..005, FR-ADM-007)', () => {
  let app: Application;
  let tokenService: TokenService;

  const createdRoleIds: Types.ObjectId[] = [];
  const createdUserIds: Types.ObjectId[] = [];
  const createdPartnerIds: Types.ObjectId[] = [];
  const createdProductIds: Types.ObjectId[] = [];
  const createdOrderIds: Types.ObjectId[] = [];
  const createdUnitIds: Types.ObjectId[] = [];
  const createdSessionIds: string[] = [];

  let fullReportsToken: string;
  let partnerOnlyToken: string;
  let catalogOnlyToken: string;
  let customerToken: string;

  const serviceAreaA = new Types.ObjectId();
  const serviceAreaB = new Types.ObjectId();
  let partnerAId: Types.ObjectId;
  let partnerBId: Types.ObjectId;

  const uniqueSuffix = Date.now().toString(36);

  beforeAll(async () => {
    await connectDatabase();
    app = createApp();
    tokenService = new TokenService();

    // 1. Roles
    const [fullRole, partnerOnlyRole, catalogOnlyRole] = await RoleModel.create([
      {
        code: `REP_FULL_${uniqueSuffix}`.toUpperCase(),
        name: 'Reports Full Analyst',
        userType: UserType.STAFF,
        permissions: [
          PermissionCode.ORDER_READ,
          PermissionCode.PARTNER_READ,
          PermissionCode.CATALOG_READ,
          PermissionCode.CUSTOMER_READ,
        ],
        isSystem: false,
        isActive: true,
      },
      {
        code: `REP_PARTNER_${uniqueSuffix}`.toUpperCase(),
        name: 'Reports Partner Only',
        userType: UserType.STAFF,
        permissions: [PermissionCode.PARTNER_READ],
        isSystem: false,
        isActive: true,
      },
      {
        code: `REP_CATALOG_${uniqueSuffix}`.toUpperCase(),
        name: 'Reports Catalog Only',
        userType: UserType.STAFF,
        permissions: [PermissionCode.CATALOG_READ],
        isSystem: false,
        isActive: true,
      },
    ]);

    for (const r of [fullRole, partnerOnlyRole, catalogOnlyRole]) {
      createdRoleIds.push(r._id as Types.ObjectId);
      registerTestFixture('Role', r._id as Types.ObjectId);
    }

    // 2. Users (Staff + Customer)
    const [fullStaff, partnerStaff, catalogStaff, customerUser] = await UserModel.create([
      {
        phone: `+9198001${Math.floor(10000 + Math.random() * 89999)}`,
        name: 'Reports Full Staff',
        userType: UserType.STAFF,
        status: UserStatus.ACTIVE,
        roles: [fullRole.code],
      },
      {
        phone: `+9198002${Math.floor(10000 + Math.random() * 89999)}`,
        name: 'Reports Partner Staff',
        userType: UserType.STAFF,
        status: UserStatus.ACTIVE,
        roles: [partnerOnlyRole.code],
      },
      {
        phone: `+9198003${Math.floor(10000 + Math.random() * 89999)}`,
        name: 'Reports Catalog Staff',
        userType: UserType.STAFF,
        status: UserStatus.ACTIVE,
        roles: [catalogOnlyRole.code],
      },
      {
        phone: `+9198004${Math.floor(10000 + Math.random() * 89999)}`,
        name: 'Reports Test Customer',
        userType: UserType.CUSTOMER,
        status: UserStatus.ACTIVE,
        roles: ['CUSTOMER'],
      },
    ]);

    for (const u of [fullStaff, partnerStaff, catalogStaff, customerUser]) {
      createdUserIds.push(u._id as Types.ObjectId);
      registerTestFixture('User', u._id as Types.ObjectId);
    }

    const s1 = await createStaffTestSession(tokenService, fullStaff);
    const s2 = await createStaffTestSession(tokenService, partnerStaff);
    const s3 = await createStaffTestSession(tokenService, catalogStaff);
    fullReportsToken = s1.accessToken;
    partnerOnlyToken = s2.accessToken;
    catalogOnlyToken = s3.accessToken;
    createdSessionIds.push(s1.sessionId, s2.sessionId, s3.sessionId);

    customerToken = tokenService.signAccessToken({
      _id: customerUser._id,
      userType: UserType.CUSTOMER,
      status: UserStatus.ACTIVE,
      roles: ['CUSTOMER'],
    } as any);

    // 3. Partners
    const [pA, pB] = await PartnerModel.create([
      {
        businessName: `Apex Materials ${uniqueSuffix}`,
        phone: `+9197001${Math.floor(10000 + Math.random() * 89999)}`,
        serviceAreaIds: [serviceAreaA],
        status: 'ACTIVE',
        deliveryMode: DeliveryMode.PARTNER_MANAGED,
      },
      {
        businessName: `Beta Aggregates ${uniqueSuffix}`,
        phone: `+9197002${Math.floor(10000 + Math.random() * 89999)}`,
        serviceAreaIds: [serviceAreaB],
        status: 'ACTIVE',
        deliveryMode: DeliveryMode.PLATFORM_MANAGED,
      },
    ]);
    partnerAId = pA._id as Types.ObjectId;
    partnerBId = pB._id as Types.ObjectId;
    createdPartnerIds.push(partnerAId, partnerBId);
    registerTestFixture('Partner', partnerAId);
    registerTestFixture('Partner', partnerBId);

    // 4. Published Product
    const prod = await ProductModel.create({
      sku: `REP-SKU-${uniqueSuffix}`.toUpperCase(),
      slug: `rep-sku-${uniqueSuffix}`,
      title: 'OPC 53 Grade Cement',
      brand: 'UltraTech',
      categoryId: new Types.ObjectId(),
      subcategoryId: new Types.ObjectId(),
      unitOfMeasure: 'BAG',
      unitSnapshot: {
        unitId: new Types.ObjectId(),
        code: 'BAG',
        name: 'Bag',
        symbol: 'bag',
        category: 'COUNT',
        isDiscrete: true,
        decimalPrecision: 0,
      },
      basePricePaise: 38000,
      minOrderQuantity: 10,
      stepQuantity: 1,
      status: 'ACTIVE',
      publishedAt: new Date(),
      createdBy: fullStaff._id,
      updatedBy: fullStaff._id,
    });
    createdProductIds.push(prod._id as Types.ObjectId);
    registerTestFixture('Product', prod._id as Types.ObjectId);

    // 5. Orders:
    // - Order 1: B2B, Area A, DELIVERED, PAID, within last 7d (grandTotal 50000, material 40000)
    // - Order 2: B2C, Area B, CANCELLED, FAILED, within last 7d (excluded from grossSales/materialSubtotal)
    // - Order 3: B2B, Area A, CONFIRMED, PAID, 45 days ago (outside default 30d window, inside 90d window)
    const now = Date.now();
    const twoDaysAgo = new Date(now - 2 * 24 * 60 * 60 * 1000);
    const fortyFiveDaysAgo = new Date(now - 45 * 24 * 60 * 60 * 1000);

    const commonAddress = {
      addressId: 'addr-1',
      label: 'Site',
      recipientName: 'Site Eng',
      phone: '+919999988888',
      streetAddress: 'Plot 12',
      city: 'Bengaluru',
      state: 'KA',
      pincode: '560001',
    };

    const [o1, o2, o3] = await OrderModel.create([
      {
        orderNumber: `ORD-REP-1-${uniqueSuffix}`.toUpperCase(),
        customerId: customerUser._id,
        customerSegment: 'B2B',
        customerSnapshot: { name: 'Builder Co', phone: '+919800000001' },
        deliveryAddressSnapshot: commonAddress,
        serviceAreaId: serviceAreaA,
        serviceAreaSnapshot: { code: 'BLR-CENTRAL', name: 'Bengaluru Central', city: 'Bengaluru', state: 'KA' },
        items: [
          {
            productId: prod._id,
            sku: prod.sku,
            title: prod.title,
            brand: prod.brand,
            unitCode: 'BAG',
            quantityPrecision: 0,
            quantity: '100',
            unitPricePaise: 400,
            lineSubtotalPaise: 40000,
            taxRatePercentage: 18,
            taxPaise: 7200,
          },
        ],
        materialSubtotalPaise: 40000,
        deliveryFeePaise: 2800,
        taxTotalPaise: 7200,
        grandTotalPaise: 50000,
        orderStatus: ParentOrderStatus.FULFILLED,
        paymentStatus: PaymentStatus.PAID,
        createdAt: twoDaysAgo,
        updatedAt: twoDaysAgo,
      },
      {
        orderNumber: `ORD-REP-2-${uniqueSuffix}`.toUpperCase(),
        customerId: customerUser._id,
        customerSegment: 'B2C',
        customerSnapshot: { name: 'Homeowner', phone: '+919800000002' },
        deliveryAddressSnapshot: commonAddress,
        serviceAreaId: serviceAreaB,
        serviceAreaSnapshot: { code: 'BLR-SOUTH', name: 'Bengaluru South', city: 'Bengaluru', state: 'KA' },
        items: [
          {
            productId: prod._id,
            sku: prod.sku,
            title: prod.title,
            brand: prod.brand,
            unitCode: 'BAG',
            quantityPrecision: 0,
            quantity: '10',
            unitPricePaise: 400,
            lineSubtotalPaise: 4000,
            taxRatePercentage: 18,
            taxPaise: 720,
          },
        ],
        materialSubtotalPaise: 4000,
        deliveryFeePaise: 500,
        taxTotalPaise: 720,
        grandTotalPaise: 5220,
        orderStatus: ParentOrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.FAILED,
        createdAt: twoDaysAgo,
        updatedAt: twoDaysAgo,
      },
      {
        orderNumber: `ORD-REP-3-${uniqueSuffix}`.toUpperCase(),
        customerId: customerUser._id,
        customerSegment: 'B2B',
        customerSnapshot: { name: 'Old Order', phone: '+919800000003' },
        deliveryAddressSnapshot: commonAddress,
        serviceAreaId: serviceAreaA,
        serviceAreaSnapshot: { code: 'BLR-CENTRAL', name: 'Bengaluru Central', city: 'Bengaluru', state: 'KA' },
        items: [
          {
            productId: prod._id,
            sku: prod.sku,
            title: prod.title,
            brand: prod.brand,
            unitCode: 'BAG',
            quantityPrecision: 0,
            quantity: '50',
            unitPricePaise: 400,
            lineSubtotalPaise: 20000,
            taxRatePercentage: 18,
            taxPaise: 3600,
          },
        ],
        materialSubtotalPaise: 20000,
        deliveryFeePaise: 1400,
        taxTotalPaise: 3600,
        grandTotalPaise: 25000,
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        createdAt: fortyFiveDaysAgo,
        updatedAt: fortyFiveDaysAgo,
      },
    ]);

    for (const o of [o1, o2, o3]) {
      createdOrderIds.push(o._id as Types.ObjectId);
      registerTestFixture('Order', o._id as Types.ObjectId);
    }

    // 6. Fulfilment Units:
    // - Unit 1: Partner A, DELIVERED in 4 hours (created 2 days ago, delivered 4h later)
    // - Unit 2: Partner B, CANCELLED
    const deliveredAt = new Date(twoDaysAgo.getTime() + 4 * 60 * 60 * 1000);
    const [u1, u2] = await FulfilmentUnitModel.create([
      {
        fulfilmentUnitNumber: `FU-REP-1-${uniqueSuffix}`.toUpperCase(),
        parentOrderId: o1._id,
        partnerId: partnerAId,
        deliveryMode: 'PARTNER_MANAGED',
        items: o1.items,
        subtotalPaise: 40000,
        deliveryFeePaise: 2800,
        totalPaise: 50000,
        fulfilmentStatus: FulfilmentStatus.DELIVERED,
        statusHistory: [
          { status: FulfilmentStatus.PENDING_ASSIGNMENT, changedBy: 'system', timestamp: twoDaysAgo },
          { status: FulfilmentStatus.DELIVERED, changedBy: 'partner', timestamp: deliveredAt },
        ],
        createdAt: twoDaysAgo,
        updatedAt: deliveredAt,
      },
      {
        fulfilmentUnitNumber: `FU-REP-2-${uniqueSuffix}`.toUpperCase(),
        parentOrderId: o2._id,
        partnerId: partnerBId,
        deliveryMode: 'PLATFORM_MANAGED',
        items: o2.items,
        subtotalPaise: 4000,
        deliveryFeePaise: 500,
        totalPaise: 5220,
        fulfilmentStatus: FulfilmentStatus.CANCELLED,
        statusHistory: [
          { status: FulfilmentStatus.CANCELLED, changedBy: 'admin', timestamp: twoDaysAgo },
        ],
        createdAt: twoDaysAgo,
        updatedAt: twoDaysAgo,
      },
    ]);

    for (const u of [u1, u2]) {
      createdUnitIds.push(u._id as Types.ObjectId);
      registerTestFixture('FulfilmentUnit', u._id as Types.ObjectId);
    }
  });

  afterAll(async () => {
    if (createdUnitIds.length > 0) {
      await FulfilmentUnitModel.deleteMany({ _id: { $in: createdUnitIds } });
    }
    if (createdOrderIds.length > 0) {
      await OrderModel.deleteMany({ _id: { $in: createdOrderIds } });
    }
    if (createdProductIds.length > 0) {
      await ProductModel.deleteMany({ _id: { $in: createdProductIds } });
    }
    if (createdPartnerIds.length > 0) {
      await PartnerModel.deleteMany({ _id: { $in: createdPartnerIds } });
    }
    await cleanupStaffTestSessions(createdSessionIds);
    if (createdUserIds.length > 0) {
      await UserModel.deleteMany({ _id: { $in: createdUserIds } });
    }
    if (createdRoleIds.length > 0) {
      await RoleModel.deleteMany({ _id: { $in: createdRoleIds } });
    }
  });

  it('rejects unauthenticated requests with 401 and customer/unpermitted staff with 403', async () => {
    const unauth = await request(app).get('/api/v1/admin/reports/overview');
    expect(unauth.status).toBe(401);

    const cust = await request(app)
      .get('/api/v1/admin/reports/overview')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(cust.status).toBe(403);

    const catalogOnly = await request(app)
      .get('/api/v1/admin/reports/overview')
      .set('Authorization', `Bearer ${catalogOnlyToken}`);
    expect(catalogOnly.status).toBe(403);
  });

  it('enforces domain RBAC masking: PARTNER_READ-only staff sees partner KPIs and null/unavailable order & customer KPIs', async () => {
    const res = await request(app)
      .get(`/api/v1/admin/reports/overview?dateRange=30d&partnerId=${partnerAId.toString()}`)
      .set('Authorization', `Bearer ${partnerOnlyToken}`);

    expect(res.status).toBe(200);
    const data = res.body.data;

    expect(data.kpis.activePartners.isAvailable).toBe(true);
    expect(data.kpis.activePartners.value).toBeGreaterThanOrEqual(2);
    expect(data.kpis.avgFulfilmentHours.isAvailable).toBe(true);
    expect(data.kpis.avgFulfilmentHours.value).toBe(4);

    // Order, catalog, and customer domains must be masked (isAvailable: false, value: null — never fake 0)
    expect(data.kpis.totalOrders.isAvailable).toBe(false);
    expect(data.kpis.totalOrders.value).toBeNull();
    expect(data.kpis.grossSalesPaise.isAvailable).toBe(false);
    expect(data.kpis.grossSalesPaise.value).toBeNull();
    expect(data.kpis.publishedProducts.isAvailable).toBe(false);
    expect(data.kpis.publishedProducts.value).toBeNull();
    expect(data.kpis.totalCustomers.isAvailable).toBe(false);
    expect(data.kpis.totalCustomers.value).toBeNull();

    expect(data.ordersByStatus).toEqual([]);
    expect(data.partnerPerformance.length).toBe(1);
  });

  it('computes accurate aggregations across 30d vs 90d, customerSegment, and serviceAreaId filters, and lists deferred metrics', async () => {
    // 30d window: includes o1 (DELIVERED, 50000) and o2 (CANCELLED, excluded from sales)
    const res30 = await request(app)
      .get(`/api/v1/admin/reports/overview?dateRange=30d&serviceAreaId=${serviceAreaA.toString()}`)
      .set('Authorization', `Bearer ${fullReportsToken}`);

    expect(res30.status).toBe(200);
    const d30 = res30.body.data;
    expect(d30.timezone).toBe('Asia/Kolkata');
    expect(d30.kpis.totalOrders.value).toBe(1);
    expect(d30.kpis.completedOrders.value).toBe(1);
    expect(d30.kpis.cancelledOrders.value).toBe(0);
    expect(d30.kpis.grossSalesPaise.value).toBe(50000);
    expect(d30.kpis.materialSubtotalPaise.value).toBe(40000);
    expect(d30.kpis.publishedProducts.value).toBeGreaterThanOrEqual(1);
    expect(d30.kpis.totalCustomers.value).toBeGreaterThanOrEqual(1);

    // 90d window for Area A: includes o1 + o3 (45 days ago)
    const res90 = await request(app)
      .get(`/api/v1/admin/reports/overview?dateRange=90d&serviceAreaId=${serviceAreaA.toString()}&customerSegment=B2B`)
      .set('Authorization', `Bearer ${fullReportsToken}`);

    expect(res90.status).toBe(200);
    const d90 = res90.body.data;
    expect(d90.kpis.totalOrders.value).toBe(2);
    expect(d90.kpis.grossSalesPaise.value).toBe(75000);
    expect(d90.kpis.materialSubtotalPaise.value).toBe(60000);

    // Empty dataset distinguishes genuine 0 from unavailable avgFulfilmentHours
    const emptyPartnerId = new Types.ObjectId().toString();
    const resEmpty = await request(app)
      .get(`/api/v1/admin/reports/overview?dateRange=7d&partnerId=${emptyPartnerId}&customerSegment=B2C&serviceAreaId=${serviceAreaA.toString()}`)
      .set('Authorization', `Bearer ${fullReportsToken}`);

    expect(resEmpty.status).toBe(200);
    expect(resEmpty.body.data.kpis.totalOrders.isAvailable).toBe(true);
    expect(resEmpty.body.data.kpis.totalOrders.value).toBe(0);
    expect(resEmpty.body.data.kpis.avgFulfilmentHours.isAvailable).toBe(false);
    expect(resEmpty.body.data.kpis.avgFulfilmentHours.value).toBeNull();

    // Deferred metrics explicitly document blocked business decisions #8, #9, #10, #11, #14
    const deferredIds = d90.deferredMetrics.map((m: { decisionId: number }) => m.decisionId);
    expect(deferredIds).toEqual([8, 9, 10, 11, 14]);
  });

  it('exports CSV with Asia/Kolkata timestamp, applied filters, and UNAVAILABLE markers for masked KPIs', async () => {
    const res = await request(app)
      .get(`/api/v1/admin/reports/export?dateRange=30d&serviceAreaId=${serviceAreaA.toString()}`)
      .set('Authorization', `Bearer ${partnerOnlyToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="thehomez-report-\d{4}-\d{2}-\d{2}\.csv"$/,
    );

    const csv = res.text;
    expect(csv).toContain('"Generated At (Asia/Kolkata)"');
    expect(csv).toContain('"Timezone","Asia/Kolkata"');
    expect(csv).toContain('"Applied Date Range"');
    expect(csv).toContain(`serviceAreaId=${serviceAreaA.toString()}`);
    expect(csv).toContain('"KPI","totalOrders","Total Orders","UNAVAILABLE","UNAVAILABLE"');
  });
});
