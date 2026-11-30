import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { Types } from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/database/database.js';
import { PartnerProductModel } from '../src/models/partner-product.model.js';
import { PartnerAvailabilityHistoryModel } from '../src/models/partner-availability-history.model.js';
import { AuditLogModel } from '../src/models/audit-log.model.js';
import { PartnerModel, type IPartnerDocument } from '../src/models/partner.model.js';
import { ServiceAreaModel, type IServiceAreaDocument } from '../src/models/service-area.model.js';
import { ProductModel, type IProductDocument } from '../src/models/product.model.js';
import { ProductVariantModel, type IProductVariantDocument } from '../src/models/product-variant.model.js';
import { ProductPricingModel } from '../src/models/product-pricing.model.js';
import { PriceHistoryModel } from '../src/models/price-history.model.js';
import { CategoryModel } from '../src/models/category.model.js';
import { UserModel } from '../src/models/user.model.js';
import { PartnerAvailabilityService } from '../src/services/partner-availability/partner-availability.service.js';
import { AuditLogService } from '../src/services/audit/audit-log.service.js';
import { productService } from '../src/services/catalog/product.service.js';
import { productVariantService } from '../src/services/catalog/product-variant.service.js';
import {
  UserType,
  UserStatus,
  PermissionCode,
  type IUserPrincipal,
} from '@thehomez/shared-types';

describe('AUD-4B Slice 3: Partner Availability Dual-Write Audit Integration Tests', () => {
  const service = new PartnerAvailabilityService();

  const partnerUserId = new Types.ObjectId();
  const staffUserId = new Types.ObjectId();
  const customerUserId = new Types.ObjectId();

  let categoryId: Types.ObjectId;
  let serviceArea1: IServiceAreaDocument;
  let partnerA: IPartnerDocument;

  let principalPartner: IUserPrincipal;
  let principalStaff: IUserPrincipal;
  let principalCustomer: IUserPrincipal;

  const createdPartnerProductIds: Types.ObjectId[] = [];
  const createdVariantIds: Types.ObjectId[] = [];
  const createdProductIds: Types.ObjectId[] = [];
  const createdPricingIds: Types.ObjectId[] = [];
  const createdPartnerIds: Types.ObjectId[] = [];
  const createdServiceAreaIds: Types.ObjectId[] = [];
  const createdCategoryIds: Types.ObjectId[] = [];
  const createdUserIds: Types.ObjectId[] = [];

  beforeAll(async () => {
    await connectDatabase();

    // 1. Users
    const partnerUser = await UserModel.create({
      _id: partnerUserId,
      phone: `+9191${Math.floor(10000000 + Math.random() * 89999999)}`,
      email: `partner-audit-${Date.now()}@thehomez.in`,
      userType: UserType.PARTNER,
      status: UserStatus.ACTIVE,
      roles: ['PARTNER_OPERATOR'],
    });
    createdUserIds.push(partnerUser._id);

    const staffUser = await UserModel.create({
      _id: staffUserId,
      phone: `+9192${Math.floor(10000000 + Math.random() * 89999999)}`,
      email: `staff-avail-audit-${Date.now()}@thehomez.in`,
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: ['OPERATIONS_MANAGER'],
    });
    createdUserIds.push(staffUser._id);

    const customerUser = await UserModel.create({
      _id: customerUserId,
      phone: `+9193${Math.floor(10000000 + Math.random() * 89999999)}`,
      email: `customer-avail-audit-${Date.now()}@thehomez.in`,
      userType: UserType.CUSTOMER,
      status: UserStatus.ACTIVE,
      roles: ['CUSTOMER'],
    });
    createdUserIds.push(customerUser._id);

    // 2. Category
    const category = await CategoryModel.create({
      code: `CAT_AVAIL_AUDIT_${Date.now()}`,
      name: 'Availability Audit Category',
      slug: `cat-avail-audit-${Date.now()}`,
      isActive: true,
      displayOrder: 1,
    });
    categoryId = category._id;
    createdCategoryIds.push(category._id);

    // 3. Service Area
    const uniquePincode = `${Math.floor(750000 + Math.random() * 99999)}`;
    serviceArea1 = await ServiceAreaModel.create({
      code: `SA_AVAIL_AUDIT_${Date.now()}`,
      name: 'Availability Audit Service Area',
      city: 'Visakhapatnam',
      state: 'Andhra Pradesh',
      countryCode: 'IN',
      pincodes: [uniquePincode],
      isActive: true,
    });
    createdServiceAreaIds.push(serviceArea1._id);

    // 4. Partner
    partnerA = await PartnerModel.create({
      businessName: 'Availability Audit Partner A',
      phone: `+9194${Math.floor(10000000 + Math.random() * 89999999)}`,
      serviceAreaIds: [serviceArea1._id],
      status: 'ACTIVE',
      deliveryMode: 'PARTNER_MANAGED',
    });
    createdPartnerIds.push(partnerA._id);

    // 5. Principals
    principalPartner = {
      id: partnerUserId.toString(),
      userType: UserType.PARTNER,
      email: partnerUser.email,
      roles: ['PARTNER_OPERATOR'],
      permissions: [PermissionCode.PARTNER_AVAILABILITY_WRITE, PermissionCode.PARTNER_AVAILABILITY_READ],
      partnerId: partnerA._id.toString(),
    };

    principalStaff = {
      id: staffUserId.toString(),
      userType: UserType.STAFF,
      email: staffUser.email,
      roles: ['OPERATIONS_MANAGER'],
      permissions: [PermissionCode.PARTNER_AVAILABILITY_WRITE, PermissionCode.PARTNER_AVAILABILITY_READ],
    };

    principalCustomer = {
      id: customerUserId.toString(),
      userType: UserType.CUSTOMER,
      email: customerUser.email,
      roles: ['CUSTOMER'],
      permissions: [PermissionCode.PARTNER_AVAILABILITY_WRITE],
    };
  });

  afterAll(async () => {
    // Teardown created test fixtures (immutable audit collections protected by test-guard)
    if (createdPricingIds.length > 0) {
      await ProductPricingModel.collection.deleteMany({ _id: { $in: createdPricingIds } });
    }
    if (createdPartnerProductIds.length > 0) {
      await PartnerProductModel.collection.deleteMany({ _id: { $in: createdPartnerProductIds } });
    }
    if (createdVariantIds.length > 0) {
      await ProductVariantModel.collection.deleteMany({ _id: { $in: createdVariantIds } });
    }
    if (createdProductIds.length > 0) {
      await ProductModel.collection.deleteMany({ _id: { $in: createdProductIds } });
    }
    if (createdPartnerIds.length > 0) {
      await PartnerModel.collection.deleteMany({ _id: { $in: createdPartnerIds } });
    }
    if (createdServiceAreaIds.length > 0) {
      await ServiceAreaModel.collection.deleteMany({ _id: { $in: createdServiceAreaIds } });
    }
    if (createdCategoryIds.length > 0) {
      await CategoryModel.collection.deleteMany({ _id: { $in: createdCategoryIds } });
    }
    if (createdUserIds.length > 0) {
      await UserModel.collection.deleteMany({ _id: { $in: createdUserIds } });
    }

    await disconnectDatabase();
  });

  // Helper to create standalone product
  async function createStandaloneProduct(): Promise<IProductDocument> {
    const prod = await ProductModel.create({
      title: `Standalone Product ${Date.now()}_${Math.floor(Math.random() * 100000)}`,
      slug: `standalone-avail-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      categoryId,
      subcategoryId: new Types.ObjectId(),
      brand: 'AvailBrand',
      sku: `AVAIL-SKU-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      hasVariants: false,
      status: 'ACTIVE',
      publishedAt: new Date(),
      publishedBy: staffUserId,
      version: 0,
      createdBy: staffUserId,
      updatedBy: staffUserId,
    });
    createdProductIds.push(prod._id);
    return prod;
  }

  // Helper to create multi-variant parent and variant
  async function createVariantProduct(): Promise<{ parent: IProductDocument; variant: IProductVariantDocument }> {
    const parent = await ProductModel.create({
      title: `Parent Product ${Date.now()}_${Math.floor(Math.random() * 100000)}`,
      slug: `parent-avail-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      categoryId,
      subcategoryId: new Types.ObjectId(),
      brand: 'AvailBrand',
      sku: `PARENT-SKU-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      hasVariants: true,
      status: 'ACTIVE',
      publishedAt: new Date(),
      publishedBy: staffUserId,
      version: 0,
      createdBy: staffUserId,
      updatedBy: staffUserId,
    });
    createdProductIds.push(parent._id);

    const variant = await ProductVariantModel.create({
      productId: parent._id,
      title: `Variant ${Date.now()}_${Math.floor(Math.random() * 100000)}`,
      sku: `VAR-SKU-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      status: 'ACTIVE',
      publishedAt: new Date(),
      publishedBy: staffUserId,
      attributes: { size: 'Large' },
      version: 0,
      createdBy: staffUserId,
      updatedBy: staffUserId,
    });
    createdVariantIds.push(variant._id);

    return { parent, variant };
  }

  // Helper to create pricing fixture
  async function createPricingFixture(options: {
    productId: Types.ObjectId;
    variantId?: Types.ObjectId | null;
    serviceAreaId?: Types.ObjectId | null;
    pricingScope: 'STANDALONE_GLOBAL' | 'STANDALONE_REGIONAL' | 'VARIANT_GLOBAL' | 'VARIANT_REGIONAL';
    b2cPricePaise: number;
    isActive?: boolean;
  }) {
    const pricing = await ProductPricingModel.create({
      productId: options.productId,
      variantId: options.variantId ?? null,
      serviceAreaId: options.serviceAreaId ?? null,
      pricingScope: options.pricingScope,
      currency: 'INR',
      b2cPricePaise: options.b2cPricePaise,
      b2cMrpPaise: options.b2cPricePaise + 5000,
      b2bPricePaise: options.b2cPricePaise - 2000,
      b2bTiers: [{ minQuantity: '10', pricePaise: options.b2cPricePaise - 4000 }],
      isActive: options.isActive ?? true,
      version: 1,
      createdBy: staffUserId,
      updatedBy: staffUserId,
    });
    createdPricingIds.push(pricing._id);
    return pricing;
  }

  // =========================================================================
  // 1. Initial Availability Creation Dual-Write
  // =========================================================================
  it('1. setAvailability creates initial link with previousState null and PARTNER actor', async () => {
    const product = await createStandaloneProduct();

    const result = await service.setAvailability(principalPartner, {
      productId: product._id.toString(),
      serviceAreaId: serviceArea1._id.toString(),
      isAvailable: true,
      minLeadTimeHours: 4,
    });

    expect(result.version).toBe(0);
    expect(result.isAvailable).toBe(true);
    createdPartnerProductIds.push(new Types.ObjectId(result.id));

    // Verify legacy history
    const history = await PartnerAvailabilityHistoryModel.findOne({
      partnerProductId: new Types.ObjectId(result.id),
    });
    expect(history).toBeDefined();
    expect(history?.previousState).toBeNull();
    expect(history?.newState).toBe(true);
    expect(history?.reason).toBe('Initial availability linking');

    // Verify canonical audit log
    const canonical = await AuditLogModel.findOne({
      'source.collection': 'partner_availability_history',
      'source.id': history!._id.toString(),
    });
    expect(canonical).toBeDefined();
    expect(canonical?.action).toBe('PARTNER_AVAILABILITY_UPDATED');
    expect(canonical?.actor.type).toBe('PARTNER');
    expect(canonical?.actor.id).toBe(partnerUserId.toString());
    expect(canonical?.target.entityType).toBe('PARTNER_AVAILABILITY');
    expect(canonical?.target.entityId).toBe(result.id);
    expect(canonical?.target.parentEntityType).toBe('PARTNER');
    expect(canonical?.target.parentEntityId).toBe(partnerA._id.toString());
    expect(canonical?.changes).toEqual([
      expect.objectContaining({
        field: 'isAvailable',
        oldValue: null,
        newValue: true,
      }),
    ]);
  });

  // =========================================================================
  // 2. Partner Self-Service Binary Toggle with PARTNER Actor
  // =========================================================================
  it('2. toggleAvailability records canonical event with PARTNER actor type', async () => {
    const product = await createStandaloneProduct();

    // Create initial link
    const initial = await service.setAvailability(principalPartner, {
      productId: product._id.toString(),
      serviceAreaId: serviceArea1._id.toString(),
      isAvailable: true,
    });
    createdPartnerProductIds.push(new Types.ObjectId(initial.id));

    // Toggle to false
    const toggled = await service.toggleAvailability(principalPartner, initial.id, {
      isAvailable: false,
      reason: 'Temporary stockout at warehouse',
    });
    expect(toggled.isAvailable).toBe(false);
    expect(toggled.version).toBe(1);

    // Verify legacy history for the toggle
    const toggleHistory = await PartnerAvailabilityHistoryModel.findOne({
      partnerProductId: new Types.ObjectId(initial.id),
      previousState: true,
      newState: false,
    });
    expect(toggleHistory).toBeDefined();
    expect(toggleHistory?.reason).toBe('Temporary stockout at warehouse');

    // Verify canonical audit event has PARTNER actor
    const canonical = await AuditLogModel.findOne({
      'source.collection': 'partner_availability_history',
      'source.id': toggleHistory!._id.toString(),
    });
    expect(canonical).toBeDefined();
    expect(canonical?.action).toBe('PARTNER_AVAILABILITY_UPDATED');
    expect(canonical?.actor.type).toBe('PARTNER');
    expect(canonical?.actor.id).toBe(partnerUserId.toString());
    expect(canonical?.changes).toEqual([
      expect.objectContaining({
        field: 'isAvailable',
        oldValue: true,
        newValue: false,
      }),
    ]);
  });

  // =========================================================================
  // 3. Admin Emergency Override with STAFF Actor
  // =========================================================================
  it('3. admin toggleAvailability records canonical event with STAFF actor type', async () => {
    const product = await createStandaloneProduct();

    // Partner sets available
    const initial = await service.setAvailability(principalPartner, {
      productId: product._id.toString(),
      serviceAreaId: serviceArea1._id.toString(),
      isAvailable: true,
    });
    createdPartnerProductIds.push(new Types.ObjectId(initial.id));

    // Admin emergency toggle with explicitPartnerId
    const adminToggled = await service.toggleAvailability(
      principalStaff,
      initial.id,
      {
        isAvailable: false,
        reason: 'Admin emergency override: quality compliance suspension',
      },
      partnerA._id.toString(),
    );
    expect(adminToggled.isAvailable).toBe(false);

    // Verify legacy history
    const overrideHistory = await PartnerAvailabilityHistoryModel.findOne({
      partnerProductId: new Types.ObjectId(initial.id),
      previousState: true,
      newState: false,
      reason: 'Admin emergency override: quality compliance suspension',
    });
    expect(overrideHistory).toBeDefined();

    // Verify canonical audit event has STAFF actor
    const canonical = await AuditLogModel.findOne({
      'source.collection': 'partner_availability_history',
      'source.id': overrideHistory!._id.toString(),
    });
    expect(canonical).toBeDefined();
    expect(canonical?.action).toBe('PARTNER_AVAILABILITY_UPDATED');
    expect(canonical?.actor.type).toBe('STAFF');
    expect(canonical?.actor.id).toBe(staffUserId.toString());
    expect(canonical?.changes).toEqual([
      expect.objectContaining({
        field: 'isAvailable',
        oldValue: true,
        newValue: false,
      }),
    ]);
  });

  // =========================================================================
  // 4. Batch Updates with 1:1 Provenance
  // =========================================================================
  it('4. batchUpdateAvailability writes 1:1 legacy and canonical events for modified items', async () => {
    const prod1 = await createStandaloneProduct();
    const prod2 = await createStandaloneProduct();

    const link1 = await service.setAvailability(principalPartner, {
      productId: prod1._id.toString(),
      serviceAreaId: serviceArea1._id.toString(),
      isAvailable: true,
    });
    const link2 = await service.setAvailability(principalPartner, {
      productId: prod2._id.toString(),
      serviceAreaId: serviceArea1._id.toString(),
      isAvailable: true,
    });
    createdPartnerProductIds.push(new Types.ObjectId(link1.id), new Types.ObjectId(link2.id));

    // Batch update: toggle both to false
    const batchResult = await service.batchUpdateAvailability(principalPartner, {
      items: [
        { id: link1.id, isAvailable: false, reason: 'Batch EOD stockout' },
        { id: link2.id, isAvailable: false, reason: 'Batch EOD stockout' },
      ],
    });
    expect(batchResult.updatedCount).toBe(2);

    // Verify each item got 1 legacy record and 1 canonical audit record
    for (const linkId of [link1.id, link2.id]) {
      const history = await PartnerAvailabilityHistoryModel.findOne({
        partnerProductId: new Types.ObjectId(linkId),
        previousState: true,
        newState: false,
      });
      expect(history).toBeDefined();

      const canonical = await AuditLogModel.findOne({
        'source.collection': 'partner_availability_history',
        'source.id': history!._id.toString(),
      });
      expect(canonical).toBeDefined();
      expect(canonical?.action).toBe('PARTNER_AVAILABILITY_UPDATED');
      expect(canonical?.actor.type).toBe('PARTNER');
      expect(canonical?.target.entityId).toBe(linkId);
    }
  });

  // =========================================================================
  // 5. Existing Update Branch Correct Actor Attribution (AUD-2 Correction)
  // =========================================================================
  it('5. setAvailability update branch attributes PARTNER actor correctly when executed by partner', async () => {
    const product = await createStandaloneProduct();

    // Create initial
    const initial = await service.setAvailability(principalPartner, {
      productId: product._id.toString(),
      serviceAreaId: serviceArea1._id.toString(),
      isAvailable: true,
    });
    createdPartnerProductIds.push(new Types.ObjectId(initial.id));

    // Re-call setAvailability with isAvailable: false (triggers existing update branch)
    const updated = await service.setAvailability(principalPartner, {
      productId: product._id.toString(),
      serviceAreaId: serviceArea1._id.toString(),
      isAvailable: false,
    });
    expect(updated.isAvailable).toBe(false);
    expect(updated.version).toBe(1);

    const updateHistory = await PartnerAvailabilityHistoryModel.findOne({
      partnerProductId: new Types.ObjectId(initial.id),
      previousState: true,
      newState: false,
      reason: 'Availability state updated via setAvailability',
    });
    expect(updateHistory).toBeDefined();

    // Verify canonical event is attributed to PARTNER (not hardcoded STAFF)
    const canonical = await AuditLogModel.findOne({
      'source.collection': 'partner_availability_history',
      'source.id': updateHistory!._id.toString(),
    });
    expect(canonical).toBeDefined();
    expect(canonical?.actor.type).toBe('PARTNER');
    expect(canonical?.actor.id).toBe(partnerUserId.toString());
  });

  // =========================================================================
  // 6. Product Archival Availability Cascade
  // =========================================================================
  it('6. deactivateAvailabilityForProduct dual-writes canonical audit with STAFF actor', async () => {
    const product = await createStandaloneProduct();

    const link = await service.setAvailability(principalPartner, {
      productId: product._id.toString(),
      serviceAreaId: serviceArea1._id.toString(),
      isAvailable: true,
    });
    createdPartnerProductIds.push(new Types.ObjectId(link.id));

    // Cascade deactivation call
    const result = await service.deactivateAvailabilityForProduct(
      product._id.toString(),
      staffUserId.toString(),
    );
    expect(result.modifiedCount).toBe(1);

    // Verify record is inactive
    const check = await PartnerProductModel.findById(link.id);
    expect(check?.isAvailable).toBe(false);

    // Verify legacy history
    const cascadeHistory = await PartnerAvailabilityHistoryModel.findOne({
      partnerProductId: new Types.ObjectId(link.id),
      previousState: true,
      newState: false,
      reason: 'Product archived: cascade availability deactivation',
    });
    expect(cascadeHistory).toBeDefined();

    // Verify canonical audit
    const canonical = await AuditLogModel.findOne({
      'source.collection': 'partner_availability_history',
      'source.id': cascadeHistory!._id.toString(),
    });
    expect(canonical).toBeDefined();
    expect(canonical?.action).toBe('PARTNER_AVAILABILITY_UPDATED');
    expect(canonical?.actor.type).toBe('STAFF');
    expect(canonical?.actor.id).toBe(staffUserId.toString());
    expect(canonical?.reason).toBe('Product archived: cascade availability deactivation');
  });

  // =========================================================================
  // 7. Variant Archival Availability Cascade
  // =========================================================================
  it('7. deactivateAvailabilityForVariant dual-writes canonical audit with STAFF actor', async () => {
    const { parent, variant } = await createVariantProduct();

    const link = await service.setAvailability(principalPartner, {
      productId: parent._id.toString(),
      variantId: variant._id.toString(),
      serviceAreaId: serviceArea1._id.toString(),
      isAvailable: true,
    });
    createdPartnerProductIds.push(new Types.ObjectId(link.id));

    // Cascade deactivation call
    const result = await service.deactivateAvailabilityForVariant(
      variant._id.toString(),
      staffUserId.toString(),
    );
    expect(result.modifiedCount).toBe(1);

    // Verify record is inactive
    const check = await PartnerProductModel.findById(link.id);
    expect(check?.isAvailable).toBe(false);

    // Verify legacy history
    const cascadeHistory = await PartnerAvailabilityHistoryModel.findOne({
      partnerProductId: new Types.ObjectId(link.id),
      previousState: true,
      newState: false,
      reason: 'Variant archived: cascade availability deactivation',
    });
    expect(cascadeHistory).toBeDefined();

    // Verify canonical audit
    const canonical = await AuditLogModel.findOne({
      'source.collection': 'partner_availability_history',
      'source.id': cascadeHistory!._id.toString(),
    });
    expect(canonical).toBeDefined();
    expect(canonical?.action).toBe('PARTNER_AVAILABILITY_UPDATED');
    expect(canonical?.actor.type).toBe('STAFF');
    expect(canonical?.actor.id).toBe(staffUserId.toString());
  });

  // =========================================================================
  // 8. Canonical Failure Rollback (Persisted Database State Inspection)
  // =========================================================================
  describe('Canonical Failure Rollback', () => {
    it('rolls back toggleAvailability completely if AuditLogService.recordEvent fails', async () => {
      const product = await createStandaloneProduct();
      const link = await service.setAvailability(principalPartner, {
        productId: product._id.toString(),
        serviceAreaId: serviceArea1._id.toString(),
        isAvailable: true,
      });
      createdPartnerProductIds.push(new Types.ObjectId(link.id));

      const historyCountBefore = await PartnerAvailabilityHistoryModel.countDocuments({
        partnerProductId: new Types.ObjectId(link.id),
      });

      // Mock AuditLogService.recordEvent to reject
      const spy = vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
        new Error('SIMULATED_CANONICAL_TOGGLE_FAILURE'),
      );

      await expect(
        service.toggleAvailability(principalPartner, link.id, { isAvailable: false }),
      ).rejects.toThrow('SIMULATED_CANONICAL_TOGGLE_FAILURE');

      // Assert persisted DB state: isAvailable remains true, version remains 0
      const persisted = await PartnerProductModel.findById(link.id);
      expect(persisted?.isAvailable).toBe(true);
      expect(persisted?.version).toBe(0);

      // Assert legacy history count did not increment
      const historyCountAfter = await PartnerAvailabilityHistoryModel.countDocuments({
        partnerProductId: new Types.ObjectId(link.id),
      });
      expect(historyCountAfter).toBe(historyCountBefore);

      spy.mockRestore();
    });

    it('rolls back product cascade availability deactivation if canonical audit fails', async () => {
      const product = await createStandaloneProduct();
      const link = await service.setAvailability(principalPartner, {
        productId: product._id.toString(),
        serviceAreaId: serviceArea1._id.toString(),
        isAvailable: true,
      });
      createdPartnerProductIds.push(new Types.ObjectId(link.id));

      const historyCountBefore = await PartnerAvailabilityHistoryModel.countDocuments({
        partnerProductId: new Types.ObjectId(link.id),
      });

      const spy = vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
        new Error('SIMULATED_CANONICAL_PROD_CASCADE_FAILURE'),
      );

      // Run with transaction session
      await expect(
        ProductModel.db.transaction(async (session) => {
          await service.deactivateAvailabilityForProduct(product._id.toString(), staffUserId.toString(), session);
        }),
      ).rejects.toThrow('SIMULATED_CANONICAL_PROD_CASCADE_FAILURE');

      // Assert persisted DB state: isAvailable remains true
      const persisted = await PartnerProductModel.findById(link.id);
      expect(persisted?.isAvailable).toBe(true);

      const historyCountAfter = await PartnerAvailabilityHistoryModel.countDocuments({
        partnerProductId: new Types.ObjectId(link.id),
      });
      expect(historyCountAfter).toBe(historyCountBefore);

      spy.mockRestore();
    });

    it('rolls back variant cascade availability deactivation if canonical audit fails', async () => {
      const { parent, variant } = await createVariantProduct();
      const link = await service.setAvailability(principalPartner, {
        productId: parent._id.toString(),
        variantId: variant._id.toString(),
        serviceAreaId: serviceArea1._id.toString(),
        isAvailable: true,
      });
      createdPartnerProductIds.push(new Types.ObjectId(link.id));

      const historyCountBefore = await PartnerAvailabilityHistoryModel.countDocuments({
        partnerProductId: new Types.ObjectId(link.id),
      });

      const spy = vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
        new Error('SIMULATED_CANONICAL_VAR_CASCADE_FAILURE'),
      );

      await expect(
        ProductVariantModel.db.transaction(async (session) => {
          await service.deactivateAvailabilityForVariant(variant._id.toString(), staffUserId.toString(), session);
        }),
      ).rejects.toThrow('SIMULATED_CANONICAL_VAR_CASCADE_FAILURE');

      const persisted = await PartnerProductModel.findById(link.id);
      expect(persisted?.isAvailable).toBe(true);

      const historyCountAfter = await PartnerAvailabilityHistoryModel.countDocuments({
        partnerProductId: new Types.ObjectId(link.id),
      });
      expect(historyCountAfter).toBe(historyCountBefore);

      spy.mockRestore();
    });

    // =======================================================================
    // Test A — Product Archival Rollback (ProductService.archiveProduct)
    // =======================================================================
    it('Test A: rolls back ProductService.archiveProduct completely when canonical audit fails during partner availability cascade', async () => {
      // Arrange:
      // - An active multi-variant parent product with child variant
      const { parent, variant } = await createVariantProduct();
      const initialParentVersion = parent.version;
      const initialVariantVersion = variant.version;

      // - At least one active pricing document (variant pricing)
      const pricing = await createPricingFixture({
        productId: parent._id,
        variantId: variant._id,
        pricingScope: 'VARIANT_GLOBAL',
        b2cPricePaise: 55000,
        isActive: true,
      });
      const initialPricingVersion = pricing.version;

      // - At least one active PartnerProduct availability record
      const link = await service.setAvailability(principalPartner, {
        productId: parent._id.toString(),
        variantId: variant._id.toString(),
        serviceAreaId: serviceArea1._id.toString(),
        isAvailable: true,
      });
      createdPartnerProductIds.push(new Types.ObjectId(link.id));
      const initialLinkVersion = link.version;

      // Baselines before archival attempt
      const baselinePriceHistoryCount = await PriceHistoryModel.countDocuments({ pricingId: pricing._id });
      const baselineAvailHistoryCount = await PartnerAvailabilityHistoryModel.countDocuments({
        partnerProductId: new Types.ObjectId(link.id),
      });
      const baselinePricingAuditCount = await AuditLogModel.countDocuments({
        'target.entityId': pricing._id.toString(),
      });
      const baselineAvailAuditCount = await AuditLogModel.countDocuments({
        'target.entityId': link.id,
      });

      // Inject a failure specifically when canonical audit service attempts to record PARTNER_AVAILABILITY_UPDATED
      const originalRecordEvent = AuditLogService.recordEvent.bind(AuditLogService);
      let pricingAuditCallCount = 0;
      let partnerAuditCallCount = 0;

      const recordEventSpy = vi.spyOn(AuditLogService, 'recordEvent').mockImplementation(
        async (event, options) => {
          if (event.action === 'PRICING_DEACTIVATED') {
            pricingAuditCallCount++;
            return originalRecordEvent(event, options);
          }
          if (event.action === 'PARTNER_AVAILABILITY_UPDATED') {
            partnerAuditCallCount++;
            throw new Error('SIMULATED_CANONICAL_PRODUCT_CASCADE_AVAILABILITY_AUDIT_FAILURE');
          }
          return originalRecordEvent(event, options);
        },
      );

      // Act: call ProductService.archiveProduct()
      await expect(
        productService.archiveProduct(parent._id.toString(), staffUserId.toString()),
      ).rejects.toThrow('SIMULATED_CANONICAL_PRODUCT_CASCADE_AVAILABILITY_AUDIT_FAILURE');

      // Verify the failure occurred at the Partner Availability canonical audit call, not an earlier pricing audit call
      expect(pricingAuditCallCount).toBeGreaterThanOrEqual(1);
      expect(partnerAuditCallCount).toBe(1);

      // Verify persisted database state after rejection:
      // 1. Product remains in its original active state
      const persistedParent = await ProductModel.findById(parent._id);
      expect(persistedParent).toBeDefined();
      expect(persistedParent?.status).toBe('ACTIVE');
      expect(persistedParent?.version).toBe(initialParentVersion);

      // 2. Child variants retain their original statuses
      const persistedVariant = await ProductVariantModel.findById(variant._id);
      expect(persistedVariant).toBeDefined();
      expect(persistedVariant?.status).toBe('ACTIVE');
      expect(persistedVariant?.version).toBe(initialVariantVersion);

      // 3. Pricing remains active with its original version
      const persistedPricing = await ProductPricingModel.findById(pricing._id);
      expect(persistedPricing).toBeDefined();
      expect(persistedPricing?.isActive).toBe(true);
      expect(persistedPricing?.version).toBe(initialPricingVersion);

      // 4. Partner availability remains active with its original version
      const persistedLink = await PartnerProductModel.findById(link.id);
      expect(persistedLink).toBeDefined();
      expect(persistedLink?.isAvailable).toBe(true);
      expect(persistedLink?.version).toBe(initialLinkVersion);

      // 5. No new price_history records remain
      const finalPriceHistoryCount = await PriceHistoryModel.countDocuments({ pricingId: pricing._id });
      expect(finalPriceHistoryCount).toBe(baselinePriceHistoryCount);

      // 6. No new partner_availability_history records remain
      const finalAvailHistoryCount = await PartnerAvailabilityHistoryModel.countDocuments({
        partnerProductId: new Types.ObjectId(link.id),
      });
      expect(finalAvailHistoryCount).toBe(baselineAvailHistoryCount);

      // 7. No canonical audit records from the aborted transaction remain
      const finalPricingAuditCount = await AuditLogModel.countDocuments({
        'target.entityId': pricing._id.toString(),
      });
      expect(finalPricingAuditCount).toBe(baselinePricingAuditCount);

      const finalAvailAuditCount = await AuditLogModel.countDocuments({
        'target.entityId': link.id,
      });
      expect(finalAvailAuditCount).toBe(baselineAvailAuditCount);

      recordEventSpy.mockRestore();
    });

    // =======================================================================
    // Test B — Variant Archival Rollback (ProductVariantService.archiveVariant)
    // =======================================================================
    it('Test B: rolls back ProductVariantService.archiveVariant completely when canonical audit fails during partner availability cascade', async () => {
      // Arrange:
      // - An active product and variant
      const { parent, variant } = await createVariantProduct();
      const initialParentVersion = parent.version;
      const initialVariantVersion = variant.version;

      // - At least one active pricing record for that variant
      const pricing = await createPricingFixture({
        productId: parent._id,
        variantId: variant._id,
        pricingScope: 'VARIANT_GLOBAL',
        b2cPricePaise: 65000,
        isActive: true,
      });
      const initialPricingVersion = pricing.version;

      // - At least one active PartnerProduct availability record
      const link = await service.setAvailability(principalPartner, {
        productId: parent._id.toString(),
        variantId: variant._id.toString(),
        serviceAreaId: serviceArea1._id.toString(),
        isAvailable: true,
      });
      createdPartnerProductIds.push(new Types.ObjectId(link.id));
      const initialLinkVersion = link.version;

      // Baselines before archival attempt
      const baselinePriceHistoryCount = await PriceHistoryModel.countDocuments({ pricingId: pricing._id });
      const baselineAvailHistoryCount = await PartnerAvailabilityHistoryModel.countDocuments({
        partnerProductId: new Types.ObjectId(link.id),
      });
      const baselinePricingAuditCount = await AuditLogModel.countDocuments({
        'target.entityId': pricing._id.toString(),
      });
      const baselineAvailAuditCount = await AuditLogModel.countDocuments({
        'target.entityId': link.id,
      });

      // Inject failure specifically at the canonical PARTNER_AVAILABILITY_UPDATED audit write inside deactivateAvailabilityForVariant()
      const originalRecordEvent = AuditLogService.recordEvent.bind(AuditLogService);
      let pricingAuditCallCount = 0;
      let partnerAuditCallCount = 0;

      const recordEventSpy = vi.spyOn(AuditLogService, 'recordEvent').mockImplementation(
        async (event, options) => {
          if (event.action === 'PRICING_DEACTIVATED') {
            pricingAuditCallCount++;
            return originalRecordEvent(event, options);
          }
          if (event.action === 'PARTNER_AVAILABILITY_UPDATED') {
            partnerAuditCallCount++;
            throw new Error('SIMULATED_CANONICAL_VARIANT_CASCADE_AVAILABILITY_AUDIT_FAILURE');
          }
          return originalRecordEvent(event, options);
        },
      );

      // Act: call ProductVariantService.archiveVariant()
      await expect(
        productVariantService.archiveVariant(
          parent._id.toString(),
          variant._id.toString(),
          staffUserId.toString(),
        ),
      ).rejects.toThrow('SIMULATED_CANONICAL_VARIANT_CASCADE_AVAILABILITY_AUDIT_FAILURE');

      // Verify the failure occurred at the Partner Availability canonical audit call, not an earlier pricing audit call
      expect(pricingAuditCallCount).toBeGreaterThanOrEqual(1);
      expect(partnerAuditCallCount).toBe(1);

      // Verify persisted database state after rejection:
      // 1. Parent product retains its original state
      const persistedParent = await ProductModel.findById(parent._id);
      expect(persistedParent).toBeDefined();
      expect(persistedParent?.status).toBe('ACTIVE');
      expect(persistedParent?.version).toBe(initialParentVersion);

      // 2. Variant remains active with its original version
      const persistedVariant = await ProductVariantModel.findById(variant._id);
      expect(persistedVariant).toBeDefined();
      expect(persistedVariant?.status).toBe('ACTIVE');
      expect(persistedVariant?.version).toBe(initialVariantVersion);

      // 3. Pricing remains active with its original version
      const persistedPricing = await ProductPricingModel.findById(pricing._id);
      expect(persistedPricing).toBeDefined();
      expect(persistedPricing?.isActive).toBe(true);
      expect(persistedPricing?.version).toBe(initialPricingVersion);

      // 4. Partner availability remains active with its original version
      const persistedLink = await PartnerProductModel.findById(link.id);
      expect(persistedLink).toBeDefined();
      expect(persistedLink?.isAvailable).toBe(true);
      expect(persistedLink?.version).toBe(initialLinkVersion);

      // 5. No new pricing legacy history remains
      const finalPriceHistoryCount = await PriceHistoryModel.countDocuments({ pricingId: pricing._id });
      expect(finalPriceHistoryCount).toBe(baselinePriceHistoryCount);

      // 6. No new availability legacy history remains
      const finalAvailHistoryCount = await PartnerAvailabilityHistoryModel.countDocuments({
        partnerProductId: new Types.ObjectId(link.id),
      });
      expect(finalAvailHistoryCount).toBe(baselineAvailHistoryCount);

      // 7. No canonical records from the aborted transaction remain
      const finalPricingAuditCount = await AuditLogModel.countDocuments({
        'target.entityId': pricing._id.toString(),
      });
      expect(finalPricingAuditCount).toBe(baselinePricingAuditCount);

      const finalAvailAuditCount = await AuditLogModel.countDocuments({
        'target.entityId': link.id,
      });
      expect(finalAvailAuditCount).toBe(baselineAvailAuditCount);

      recordEventSpy.mockRestore();
    });
  });

  // =========================================================================
  // 9. Repeated No-Op Requests Create No Duplicate History
  // =========================================================================
  it('9. repeated toggle to already-current value produces zero new history or audit records', async () => {
    const product = await createStandaloneProduct();
    const link = await service.setAvailability(principalPartner, {
      productId: product._id.toString(),
      serviceAreaId: serviceArea1._id.toString(),
      isAvailable: true,
    });
    createdPartnerProductIds.push(new Types.ObjectId(link.id));

    // First toggle to false
    await service.toggleAvailability(principalPartner, link.id, { isAvailable: false });

    const historyCount1 = await PartnerAvailabilityHistoryModel.countDocuments({
      partnerProductId: new Types.ObjectId(link.id),
    });
    const auditCount1 = await AuditLogModel.countDocuments({
      'target.entityId': link.id,
    });

    // Repeat toggle to false (no-op)
    const repeated = await service.toggleAvailability(principalPartner, link.id, { isAvailable: false });
    expect(repeated.isAvailable).toBe(false);

    const historyCount2 = await PartnerAvailabilityHistoryModel.countDocuments({
      partnerProductId: new Types.ObjectId(link.id),
    });
    const auditCount2 = await AuditLogModel.countDocuments({
      'target.entityId': link.id,
    });

    expect(historyCount2).toBe(historyCount1);
    expect(auditCount2).toBe(auditCount1);
  });

  // =========================================================================
  // 10. Unsupported Actor Types Are Not Silently Attributed to STAFF
  // =========================================================================
  it('10. rejects unsupported principal types and never classifies CUSTOMER as STAFF', async () => {
    const product = await createStandaloneProduct();

    // 1. Service entry boundary rejects unsupported userType
    await expect(
      service.setAvailability(principalCustomer, {
        productId: product._id.toString(),
        serviceAreaId: serviceArea1._id.toString(),
        isAvailable: true,
      }),
    ).rejects.toThrow('Access denied for userType');

    // 2. resolveAuditActor defensively rejects non-staff/non-partner principals
    expect(() => (service as any).resolveAuditActor(principalCustomer)).toThrow(
      'Unsupported principal userType for availability audit: "CUSTOMER"',
    );

    // Verify no audit or history record was written
    const historyCount = await PartnerAvailabilityHistoryModel.countDocuments({
      productId: product._id,
    });
    const auditCount = await AuditLogModel.countDocuments({
      'target.entityId': product._id.toString(),
    });
    expect(historyCount).toBe(0);
    expect(auditCount).toBe(0);
  });
});
