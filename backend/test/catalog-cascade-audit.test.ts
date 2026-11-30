import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { Types } from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/database/database.js';
import { ProductModel, type IProductDocument } from '../src/models/product.model.js';
import { ProductVariantModel, type IProductVariantDocument } from '../src/models/product-variant.model.js';
import { ProductPricingModel } from '../src/models/product-pricing.model.js';
import { PriceHistoryModel } from '../src/models/price-history.model.js';
import { AuditLogModel } from '../src/models/audit-log.model.js';
import { CategoryModel } from '../src/models/category.model.js';
import { ServiceAreaModel } from '../src/models/service-area.model.js';
import { UserModel } from '../src/models/user.model.js';
import { productService } from '../src/services/catalog/product.service.js';
import { productVariantService } from '../src/services/catalog/product-variant.service.js';
import { AuditLogService } from '../src/services/audit/audit-log.service.js';
import { UserType, UserStatus } from '@thehomez/shared-types';

describe('AUD-4B Slice 2: Catalogue Cascade Pricing Audit Dual-Write Tests', () => {
  const staffUserId = new Types.ObjectId();
  let categoryId: Types.ObjectId;
  let serviceAreaId: Types.ObjectId;

  // Tracked fixture IDs for teardown
  const createdProductIds: Types.ObjectId[] = [];
  const createdVariantIds: Types.ObjectId[] = [];
  const createdPricingIds: Types.ObjectId[] = [];
  const createdServiceAreaIds: Types.ObjectId[] = [];
  const createdCategoryIds: Types.ObjectId[] = [];
  const createdUserIds: Types.ObjectId[] = [];

  beforeAll(async () => {
    await connectDatabase();

    // 1. Staff User Fixture
    const staffUser = await UserModel.create({
      _id: staffUserId,
      phone: `+9198${Math.floor(10000000 + Math.random() * 89999999)}`,
      email: `staff-cascade-${Date.now()}@thehomez.in`,
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: ['CATALOG_MANAGER'],
    });
    createdUserIds.push(staffUser._id);

    // 2. Category Fixture
    const category = await CategoryModel.create({
      code: `CAT_CASCADE_${Date.now()}`,
      name: 'Catalogue Cascade Audit Category',
      slug: `cat-cascade-audit-${Date.now()}`,
      isActive: true,
      displayOrder: 1,
    });
    categoryId = category._id;
    createdCategoryIds.push(category._id);

    // 3. Service Area Fixture with isolated non-conflicting pincode
    const uniquePincode = `${Math.floor(700000 + Math.random() * 99999)}`;
    const serviceArea = await ServiceAreaModel.create({
      code: `SA_CASCADE_${Date.now()}`,
      name: 'Cascade Audit Service Area',
      city: 'Hyderabad',
      state: 'Telangana',
      countryCode: 'IN',
      pincodes: [uniquePincode],
      isActive: true,
    });
    serviceAreaId = serviceArea._id;
    createdServiceAreaIds.push(serviceArea._id);
  });

  afterAll(async () => {
    // Teardown created test fixtures (PriceHistory and AuditLog are append-only immutable and guarded)
    if (createdPricingIds.length > 0) {
      await ProductPricingModel.collection.deleteMany({ _id: { $in: createdPricingIds } });
    }
    if (createdVariantIds.length > 0) {
      await ProductVariantModel.collection.deleteMany({ _id: { $in: createdVariantIds } });
    }
    if (createdProductIds.length > 0) {
      await ProductModel.collection.deleteMany({ _id: { $in: createdProductIds } });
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

  // Helper to create a product
  async function createProductFixture(isMultiVariant = false): Promise<IProductDocument> {
    const prod = await ProductModel.create({
      title: `Test Product ${Date.now()}_${Math.floor(Math.random() * 100000)}`,
      slug: `test-prod-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      categoryId,
      subcategoryId: new Types.ObjectId(),
      brand: 'TestBrand',
      sku: `PROD-SKU-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      hasVariants: isMultiVariant,
      status: 'ACTIVE',
      version: 0,
      createdBy: staffUserId,
      updatedBy: staffUserId,
    });
    createdProductIds.push(prod._id);
    return prod;
  }

  // Helper to create a variant
  async function createVariantFixture(productId: Types.ObjectId): Promise<IProductVariantDocument> {
    const variant = await ProductVariantModel.create({
      productId,
      title: `Variant ${Date.now()}_${Math.random()}`,
      sku: `SKU-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      status: 'ACTIVE',
      attributes: { size: 'Standard' },
      version: 1,
      createdBy: staffUserId,
      updatedBy: staffUserId,
    });
    createdVariantIds.push(variant._id);
    return variant;
  }

  // Helper to create pricing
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
  // 1. Product Cascade Deactivation Dual-Write (Multi-Pricing 1:N)
  // =========================================================================
  describe('Product Cascade Pricing Deactivation Dual-Write', () => {
    it('deactivates multiple active pricing records atomically and creates 1:1 legacy and canonical audit events', async () => {
      const parent = await createProductFixture(true);
      const var1 = await createVariantFixture(parent._id);
      const var2 = await createVariantFixture(parent._id);

      // Create 3 active pricing records across variants (1 global on var1, 1 regional on var1, 1 global on var2)
      const pricing1 = await createPricingFixture({
        productId: parent._id,
        variantId: var1._id,
        serviceAreaId: null,
        pricingScope: 'VARIANT_GLOBAL',
        b2cPricePaise: 40000,
      });

      const pricing2 = await createPricingFixture({
        productId: parent._id,
        variantId: var1._id,
        serviceAreaId: serviceAreaId,
        pricingScope: 'VARIANT_REGIONAL',
        b2cPricePaise: 45000,
      });

      const pricing3 = await createPricingFixture({
        productId: parent._id,
        variantId: var2._id,
        serviceAreaId: null,
        pricingScope: 'VARIANT_GLOBAL',
        b2cPricePaise: 55000,
      });

      // Also create 1 ALREADY INACTIVE pricing record on var2 (must not be touched or audited)
      const inactivePricing = await createPricingFixture({
        productId: parent._id,
        variantId: var2._id,
        serviceAreaId: serviceAreaId,
        pricingScope: 'VARIANT_REGIONAL',
        b2cPricePaise: 48000,
        isActive: false,
      });

      // Execute product archival
      const archived = await productService.archiveProduct(parent._id.toString(), staffUserId.toString());
      expect(archived.status).toBe('ARCHIVED');

      // Verify all 3 previously active pricings are now inactive with incremented versions
      const check1 = await ProductPricingModel.findById(pricing1._id);
      const check2 = await ProductPricingModel.findById(pricing2._id);
      const check3 = await ProductPricingModel.findById(pricing3._id);
      const checkInactive = await ProductPricingModel.findById(inactivePricing._id);

      expect(check1?.isActive).toBe(false);
      expect(check1?.version).toBe(2);
      expect(check2?.isActive).toBe(false);
      expect(check2?.version).toBe(2);
      expect(check3?.isActive).toBe(false);
      expect(check3?.version).toBe(2);

      // Inactive pricing remains untouched at version 1
      expect(checkInactive?.isActive).toBe(false);
      expect(checkInactive?.version).toBe(1);

      // Verify legacy price_history records (exactly 3 DEACTIVATED records for this product)
      const legacyHistory = await PriceHistoryModel.find({
        productId: parent._id,
        action: 'DEACTIVATED',
      });
      expect(legacyHistory).toHaveLength(3);

      const historyPricingIds = legacyHistory.map((h) => h.pricingId.toString());
      expect(historyPricingIds).toContain(pricing1._id.toString());
      expect(historyPricingIds).toContain(pricing2._id.toString());
      expect(historyPricingIds).toContain(pricing3._id.toString());
      expect(historyPricingIds).not.toContain(inactivePricing._id.toString());

      // Verify canonical audit_logs records (exactly 3 canonical events with 1:1 provenance)
      for (const h of legacyHistory) {
        const canonicalLog = await AuditLogModel.findOne({
          'source.collection': 'price_history',
          'source.id': h._id.toString(),
        });

        expect(canonicalLog).toBeDefined();
        expect(canonicalLog?.action).toBe('PRICING_DEACTIVATED');
        expect(canonicalLog?.target.entityType).toBe('PRICING');
        expect(canonicalLog?.target.entityId).toBe(h.pricingId.toString());
        expect(canonicalLog?.actor.id).toBe(staffUserId.toString());
        expect(canonicalLog?.actor.type).toBe('STAFF');
        expect(canonicalLog?.reason).toBe('Product archived: cascade pricing deactivation');
        expect(canonicalLog?.changes).toEqual([
          expect.objectContaining({
            field: 'isActive',
            oldValue: true,
            newValue: false,
          }),
        ]);
      }
    });

    it('is idempotent on repeat product archival and produces no duplicate audit events', async () => {
      const parent = await createProductFixture(false);
      const pricing = await createPricingFixture({
        productId: parent._id,
        pricingScope: 'STANDALONE_GLOBAL',
        b2cPricePaise: 30000,
      });

      // First archival
      await productService.archiveProduct(parent._id.toString(), staffUserId.toString());

      const historyCountFirst = await PriceHistoryModel.countDocuments({ pricingId: pricing._id });
      const canonicalCountFirst = await AuditLogModel.countDocuments({ 'target.entityId': pricing._id.toString() });

      expect(historyCountFirst).toBe(1);
      expect(canonicalCountFirst).toBe(1);

      // Second archival (repeat)
      const secondResult = await productService.archiveProduct(parent._id.toString(), staffUserId.toString());
      expect(secondResult.status).toBe('ARCHIVED');

      // Zero new records created
      const historyCountSecond = await PriceHistoryModel.countDocuments({ pricingId: pricing._id });
      const canonicalCountSecond = await AuditLogModel.countDocuments({ 'target.entityId': pricing._id.toString() });

      expect(historyCountSecond).toBe(1);
      expect(canonicalCountSecond).toBe(1);
    });

    it('rolls back the entire transaction if canonical AuditLogService.recordEvent fails during product cascade', async () => {
      const parent = await createProductFixture(false);
      const pricing = await createPricingFixture({
        productId: parent._id,
        pricingScope: 'STANDALONE_GLOBAL',
        b2cPricePaise: 35000,
      });

      // Spy on AuditLogService.recordEvent and reject
      const recordEventSpy = vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
        new Error('SIMULATED_CANONICAL_CASCADE_FAILURE'),
      );

      await expect(
        productService.archiveProduct(parent._id.toString(), staffUserId.toString()),
      ).rejects.toThrow('SIMULATED_CANONICAL_CASCADE_FAILURE');

      // Verify persisted database state: Product is NOT archived
      const persistedProd = await ProductModel.findById(parent._id);
      expect(persistedProd?.status).toBe('ACTIVE');

      // Persisted pricing is NOT deactivated and version was NOT incremented
      const persistedPricing = await ProductPricingModel.findById(pricing._id);
      expect(persistedPricing?.isActive).toBe(true);
      expect(persistedPricing?.version).toBe(1);

      // Persisted legacy history has ZERO records
      const persistedHistory = await PriceHistoryModel.find({ pricingId: pricing._id });
      expect(persistedHistory).toHaveLength(0);

      // Persisted canonical audit has ZERO records
      const persistedAudit = await AuditLogModel.find({ 'target.entityId': pricing._id.toString() });
      expect(persistedAudit).toHaveLength(0);

      recordEventSpy.mockRestore();
    });
  });

  // =========================================================================
  // 2. Variant Cascade Deactivation Dual-Write (Global & Regional)
  // =========================================================================
  describe('Variant Cascade Pricing Deactivation Dual-Write', () => {
    it('deactivates variant global and regional pricing records atomically and creates 1:1 legacy and canonical audit events', async () => {
      const parent = await createProductFixture(true);
      const variant = await createVariantFixture(parent._id);

      // Create 1 variant global pricing and 1 variant regional pricing
      const globalPricing = await createPricingFixture({
        productId: parent._id,
        variantId: variant._id,
        serviceAreaId: null,
        pricingScope: 'VARIANT_GLOBAL',
        b2cPricePaise: 60000,
      });

      const regionalPricing = await createPricingFixture({
        productId: parent._id,
        variantId: variant._id,
        serviceAreaId: serviceAreaId,
        pricingScope: 'VARIANT_REGIONAL',
        b2cPricePaise: 65000,
      });

      // Execute variant archival
      const archived = await productVariantService.archiveVariant(
        parent._id.toString(),
        variant._id.toString(),
        staffUserId.toString(),
      );
      expect(archived.status).toBe('ARCHIVED');

      // Parent product remains ACTIVE
      const parentCheck = await ProductModel.findById(parent._id);
      expect(parentCheck?.status).toBe('ACTIVE');

      // Both pricings are deactivated
      const checkGlobal = await ProductPricingModel.findById(globalPricing._id);
      const checkRegional = await ProductPricingModel.findById(regionalPricing._id);
      expect(checkGlobal?.isActive).toBe(false);
      expect(checkGlobal?.version).toBe(2);
      expect(checkRegional?.isActive).toBe(false);
      expect(checkRegional?.version).toBe(2);

      // Verify legacy price_history records (exactly 2 for this variant)
      const legacyHistory = await PriceHistoryModel.find({
        variantId: variant._id,
        action: 'DEACTIVATED',
      });
      expect(legacyHistory).toHaveLength(2);

      // Verify canonical audit_logs records
      for (const h of legacyHistory) {
        const canonicalLog = await AuditLogModel.findOne({
          'source.collection': 'price_history',
          'source.id': h._id.toString(),
        });

        expect(canonicalLog).toBeDefined();
        expect(canonicalLog?.action).toBe('PRICING_DEACTIVATED');
        expect(canonicalLog?.target.entityType).toBe('PRICING');
        expect(canonicalLog?.target.entityId).toBe(h.pricingId.toString());
        expect(canonicalLog?.actor.id).toBe(staffUserId.toString());
        expect(canonicalLog?.actor.type).toBe('STAFF');
        expect(canonicalLog?.reason).toBe('Variant archived: cascade pricing deactivation');
        expect(canonicalLog?.changes).toEqual([
          expect.objectContaining({
            field: 'isActive',
            oldValue: true,
            newValue: false,
          }),
        ]);
      }
    });

    it('is idempotent on repeat variant archival and produces no duplicate audit events', async () => {
      const parent = await createProductFixture(true);
      const variant = await createVariantFixture(parent._id);
      const pricing = await createPricingFixture({
        productId: parent._id,
        variantId: variant._id,
        pricingScope: 'VARIANT_GLOBAL',
        b2cPricePaise: 70000,
      });

      // First archival
      await productVariantService.archiveVariant(
        parent._id.toString(),
        variant._id.toString(),
        staffUserId.toString(),
      );

      const historyCountFirst = await PriceHistoryModel.countDocuments({ pricingId: pricing._id });
      const canonicalCountFirst = await AuditLogModel.countDocuments({ 'target.entityId': pricing._id.toString() });

      expect(historyCountFirst).toBe(1);
      expect(canonicalCountFirst).toBe(1);

      // Second archival (repeat)
      const secondResult = await productVariantService.archiveVariant(
        parent._id.toString(),
        variant._id.toString(),
        staffUserId.toString(),
      );
      expect(secondResult.status).toBe('ARCHIVED');

      // Zero new records created
      const historyCountSecond = await PriceHistoryModel.countDocuments({ pricingId: pricing._id });
      const canonicalCountSecond = await AuditLogModel.countDocuments({ 'target.entityId': pricing._id.toString() });

      expect(historyCountSecond).toBe(1);
      expect(canonicalCountSecond).toBe(1);
    });

    it('rolls back the entire transaction if canonical AuditLogService.recordEvent fails during variant cascade', async () => {
      const parent = await createProductFixture(true);
      const variant = await createVariantFixture(parent._id);
      const pricing = await createPricingFixture({
        productId: parent._id,
        variantId: variant._id,
        pricingScope: 'VARIANT_GLOBAL',
        b2cPricePaise: 75000,
      });

      // Spy on AuditLogService.recordEvent and reject
      const recordEventSpy = vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValueOnce(
        new Error('SIMULATED_CANONICAL_VARIANT_CASCADE_FAILURE'),
      );

      await expect(
        productVariantService.archiveVariant(
          parent._id.toString(),
          variant._id.toString(),
          staffUserId.toString(),
        ),
      ).rejects.toThrow('SIMULATED_CANONICAL_VARIANT_CASCADE_FAILURE');

      // Verify persisted database state: Variant is NOT archived
      const persistedVariant = await ProductVariantModel.findById(variant._id);
      expect(persistedVariant?.status).toBe('ACTIVE');

      // Persisted pricing is NOT deactivated and version was NOT incremented
      const persistedPricing = await ProductPricingModel.findById(pricing._id);
      expect(persistedPricing?.isActive).toBe(true);
      expect(persistedPricing?.version).toBe(1);

      // Persisted legacy history has ZERO records
      const persistedHistory = await PriceHistoryModel.find({ pricingId: pricing._id });
      expect(persistedHistory).toHaveLength(0);

      // Persisted canonical audit has ZERO records
      const persistedAudit = await AuditLogModel.find({ 'target.entityId': pricing._id.toString() });
      expect(persistedAudit).toHaveLength(0);

      recordEventSpy.mockRestore();
    });
  });
});
