import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import mongoose, { Types, type ClientSession } from 'mongoose';
import { AdminOrderService } from '../src/services/admin-order/admin-order.service.js';
import { OrderModel } from '../src/models/order.model.js';
import { FulfilmentUnitModel } from '../src/models/fulfilment-unit.model.js';
import { PartnerModel } from '../src/models/partner.model.js';
import { OrderAuditLogModel } from '../src/models/order-audit-log.model.js';
import { AuditLogService } from '../src/services/audit/audit-log.service.js';
import { AdminOrderError } from '../src/services/admin-order/admin-order.errors.js';
import {
  ParentOrderStatus,
  FulfilmentStatus,
  PaymentStatus,
  type IUserPrincipal,
} from '@thehomez/shared-types';

describe('AUD-3: Admin Order Canonical Audit Integration & Provenance Verification', () => {
  let service: AdminOrderService;
  const mockPrincipal: IUserPrincipal = {
    id: new Types.ObjectId().toHexString(),
    email: 'order.admin@thehomez.in',
    userType: 'STAFF' as any,
    roles: ['OPS_MANAGER'],
  };

  const orderId = new Types.ObjectId().toHexString();
  const fulfilmentUnitId = new Types.ObjectId().toHexString();
  const oldPartnerId = new Types.ObjectId();
  const newPartnerId = new Types.ObjectId();
  const serviceAreaId = new Types.ObjectId();

  let mockSession: ClientSession;
  let transactionAborted = false;
  let transactionCommitted = false;

  const createMockQuery = (result: any) => {
    const q: any = {
      lean: vi.fn().mockResolvedValue(result),
      session: vi.fn().mockImplementation(() => ({
        lean: vi.fn().mockResolvedValue(result),
        then: (resolve: any) => Promise.resolve(result).then(resolve),
      })),
      then: (resolve: any) => Promise.resolve(result).then(resolve),
    };
    return q;
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    service = new AdminOrderService();
    transactionAborted = false;
    transactionCommitted = false;

    mockSession = {
      startTransaction: vi.fn(),
      commitTransaction: vi.fn(async () => {
        transactionCommitted = true;
      }),
      abortTransaction: vi.fn(async () => {
        transactionAborted = true;
      }),
      endSession: vi.fn(async () => {}),
      inTransaction: vi.fn(() => true),
    } as unknown as ClientSession;

    vi.spyOn(mongoose, 'startSession').mockResolvedValue(mockSession);

    // Mock getOrderById to avoid DB dependency on response mapping
    vi.spyOn(service, 'getOrderById').mockResolvedValue({
      id: orderId,
      orderNumber: 'THZ-ORD-1001',
    } as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. cancelOrder Canonical Audit Integration', () => {
    it('creates legacy audit and canonical audit event with matching provenance and session', async () => {
      const mockOrder: any = {
        _id: new Types.ObjectId(orderId),
        orderNumber: 'THZ-ORD-1001',
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        statusHistory: [],
        save: vi.fn(async function (this: any) {
          return this;
        }),
      };

      const mockUnit: any = {
        _id: new Types.ObjectId(fulfilmentUnitId),
        fulfilmentUnitNumber: 'UNIT-1',
        fulfilmentStatus: FulfilmentStatus.ASSIGNED,
        statusHistory: [],
        save: vi.fn(async function (this: any) {
          return this;
        }),
      };

      vi.spyOn(OrderModel, 'findById').mockResolvedValue(mockOrder);
      vi.spyOn(FulfilmentUnitModel, 'find').mockImplementation(() =>
        createMockQuery([mockUnit]),
      );

      const legacyAuditId = new Types.ObjectId();
      const legacyCreateSpy = vi.spyOn(OrderAuditLogModel, 'create').mockResolvedValue([
        {
          _id: legacyAuditId,
          orderId: mockOrder._id,
          action: 'ORDER_CANCELLED',
        },
      ] as any);

      const canonicalRecordSpy = vi
        .spyOn(AuditLogService, 'recordEvent')
        .mockResolvedValue({} as any);

      await service.cancelOrder(
        orderId,
        mockPrincipal,
        'Customer requested immediate cancellation',
        { ip: '192.168.1.10', userAgent: 'AdminPortal/1.0' },
      );

      // Verify legacy write received session
      expect(legacyCreateSpy).toHaveBeenCalledTimes(1);
      expect(legacyCreateSpy).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            orderId: mockOrder._id,
            action: 'ORDER_CANCELLED',
            reason: 'Customer requested immediate cancellation',
          }),
        ]),
        { session: mockSession },
      );

      // Verify canonical write received identical session and legacy provenance
      expect(canonicalRecordSpy).toHaveBeenCalledTimes(1);
      expect(canonicalRecordSpy).toHaveBeenCalledWith(
        {
          action: 'ORDER_CANCELLED',
          actor: {
            id: mockPrincipal.id,
            type: 'STAFF',
            role: 'OPS_MANAGER',
            email: 'order.admin@thehomez.in',
          },
          target: {
            entityType: 'ORDER',
            entityId: orderId,
            label: 'THZ-ORD-1001',
          },
          reason: 'Customer requested immediate cancellation',
          changes: [
            {
              field: 'orderStatus',
              oldValue: ParentOrderStatus.CONFIRMED,
              newValue: ParentOrderStatus.CANCELLED,
            },
            {
              field: 'paymentStatus',
              oldValue: PaymentStatus.PAID,
              newValue: PaymentStatus.REFUND_PENDING,
            },
            {
              field: 'affectedFulfilmentUnitsCount',
              oldValue: 0,
              newValue: 1,
            },
          ],
          metadata: {
            ipAddress: '192.168.1.10',
            userAgent: 'AdminPortal/1.0',
          },
          source: {
            collection: 'order_audit_logs',
            id: legacyAuditId.toString(),
          },
        },
        { session: mockSession },
      );

      expect(transactionCommitted).toBe(true);
      expect(transactionAborted).toBe(false);
    });

    it('aborts the transaction when canonical audit recording fails in cancelOrder', async () => {
      const mockOrder: any = {
        _id: new Types.ObjectId(orderId),
        orderNumber: 'THZ-ORD-1001',
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.UNPAID,
        statusHistory: [],
        save: vi.fn(),
      };

      vi.spyOn(OrderModel, 'findById').mockResolvedValue(mockOrder);
      vi.spyOn(FulfilmentUnitModel, 'find').mockImplementation(() =>
        createMockQuery([]),
      );

      vi.spyOn(OrderAuditLogModel, 'create').mockResolvedValue([
        { _id: new Types.ObjectId() },
      ] as any);

      vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValue(
        new Error('CANONICAL_AUDIT_WRITE_FAILURE'),
      );

      await expect(
        service.cancelOrder(orderId, mockPrincipal, 'Valid cancellation reason'),
      ).rejects.toThrow('CANONICAL_AUDIT_WRITE_FAILURE');

      expect(transactionAborted).toBe(true);
      expect(transactionCommitted).toBe(false);
    });

    it('throws error and aborts if legacy audit creation returns empty in cancelOrder', async () => {
      const mockOrder: any = {
        _id: new Types.ObjectId(orderId),
        orderNumber: 'THZ-ORD-1001',
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.UNPAID,
        statusHistory: [],
        save: vi.fn(),
      };

      vi.spyOn(OrderModel, 'findById').mockResolvedValue(mockOrder);
      vi.spyOn(FulfilmentUnitModel, 'find').mockImplementation(() =>
        createMockQuery([]),
      );

      vi.spyOn(OrderAuditLogModel, 'create').mockResolvedValue([] as any);

      await expect(
        service.cancelOrder(orderId, mockPrincipal, 'Valid cancellation reason'),
      ).rejects.toThrow(AdminOrderError);

      expect(transactionAborted).toBe(true);
    });
  });

  describe('2. reassignPartner Canonical Audit Integration', () => {
    it('creates legacy audit and canonical audit event with unit identification and exact provenance', async () => {
      const mockFulfilmentUnit: any = {
        _id: new Types.ObjectId(fulfilmentUnitId),
        fulfilmentUnitNumber: 'UNIT-400',
        parentOrderId: new Types.ObjectId(orderId),
        partnerId: oldPartnerId,
        fulfilmentStatus: FulfilmentStatus.ASSIGNED,
        statusHistory: [],
        save: vi.fn(async function (this: any) {
          return this;
        }),
      };

      const mockParentOrder: any = {
        _id: new Types.ObjectId(orderId),
        orderNumber: 'THZ-ORD-2002',
        serviceAreaId,
        serviceAreaSnapshot: { name: 'Bengaluru Central' },
      };

      const mockTargetPartner: any = {
        _id: newPartnerId,
        businessName: 'Cement Depot East',
        status: 'ACTIVE',
        serviceAreaIds: [serviceAreaId],
      };

      vi.spyOn(FulfilmentUnitModel, 'findById').mockResolvedValue(mockFulfilmentUnit);
      vi.spyOn(PartnerModel, 'findById').mockResolvedValue(mockTargetPartner);
      vi.spyOn(OrderModel, 'findById').mockResolvedValue(mockParentOrder);

      const legacyAuditId = new Types.ObjectId();
      const legacyCreateSpy = vi.spyOn(OrderAuditLogModel, 'create').mockResolvedValue([
        {
          _id: legacyAuditId,
          orderId: mockParentOrder._id,
          fulfilmentUnitId: mockFulfilmentUnit._id,
          action: 'PARTNER_REASSIGNED',
        },
      ] as any);

      const canonicalRecordSpy = vi
        .spyOn(AuditLogService, 'recordEvent')
        .mockResolvedValue({} as any);

      await service.reassignPartner(
        fulfilmentUnitId,
        newPartnerId.toHexString(),
        mockPrincipal,
        'Reallocating capacity to closer yard',
        { ip: '10.0.0.5', userAgent: 'OpsConsole/2.1' },
      );

      // Verify legacy write received session
      expect(legacyCreateSpy).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            orderId: mockParentOrder._id,
            fulfilmentUnitId: mockFulfilmentUnit._id,
            action: 'PARTNER_REASSIGNED',
            reason: 'Reallocating capacity to closer yard',
          }),
        ]),
        { session: mockSession },
      );

      // Verify canonical write targets ORDER while identifying unit in label and deltas
      expect(canonicalRecordSpy).toHaveBeenCalledWith(
        {
          action: 'PARTNER_REASSIGNED',
          actor: {
            id: mockPrincipal.id,
            type: 'STAFF',
            role: 'OPS_MANAGER',
            email: 'order.admin@thehomez.in',
          },
          target: {
            entityType: 'ORDER',
            entityId: orderId,
            label: 'Order THZ-ORD-2002 (Unit: UNIT-400)',
          },
          reason: 'Reallocating capacity to closer yard',
          changes: [
            {
              field: 'partnerId',
              oldValue: oldPartnerId.toString(),
              newValue: newPartnerId.toString(),
            },
            {
              field: 'partnerBusinessName',
              oldValue: null,
              newValue: 'Cement Depot East',
            },
          ],
          metadata: {
            ipAddress: '10.0.0.5',
            userAgent: 'OpsConsole/2.1',
          },
          source: {
            collection: 'order_audit_logs',
            id: legacyAuditId.toString(),
          },
        },
        { session: mockSession },
      );

      expect(transactionCommitted).toBe(true);
      expect(transactionAborted).toBe(false);
    });

    it('aborts the transaction when canonical audit recording fails in reassignPartner', async () => {
      const mockFulfilmentUnit: any = {
        _id: new Types.ObjectId(fulfilmentUnitId),
        fulfilmentUnitNumber: 'UNIT-400',
        parentOrderId: new Types.ObjectId(orderId),
        partnerId: oldPartnerId,
        fulfilmentStatus: FulfilmentStatus.ASSIGNED,
        statusHistory: [],
        save: vi.fn(),
      };

      const mockParentOrder: any = {
        _id: new Types.ObjectId(orderId),
        orderNumber: 'THZ-ORD-2002',
        serviceAreaId,
        serviceAreaSnapshot: { name: 'Bengaluru Central' },
      };

      const mockTargetPartner: any = {
        _id: newPartnerId,
        businessName: 'Cement Depot East',
        status: 'ACTIVE',
        serviceAreaIds: [serviceAreaId],
      };

      vi.spyOn(FulfilmentUnitModel, 'findById').mockResolvedValue(mockFulfilmentUnit);
      vi.spyOn(PartnerModel, 'findById').mockResolvedValue(mockTargetPartner);
      vi.spyOn(OrderModel, 'findById').mockResolvedValue(mockParentOrder);

      vi.spyOn(OrderAuditLogModel, 'create').mockResolvedValue([
        { _id: new Types.ObjectId() },
      ] as any);

      vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValue(
        new Error('AUDIT_LOG_UNAVAILABLE'),
      );

      await expect(
        service.reassignPartner(
          fulfilmentUnitId,
          newPartnerId.toHexString(),
          mockPrincipal,
          'Operational reallocation',
        ),
      ).rejects.toThrow('AUDIT_LOG_UNAVAILABLE');

      expect(transactionAborted).toBe(true);
      expect(transactionCommitted).toBe(false);
    });
  });

  describe('3. updateFulfilmentStatus Canonical Audit Integration', () => {
    it('creates canonical audit targeting FULFILMENT_UNIT with parent ORDER reference and provenance', async () => {
      const mockFulfilmentUnit: any = {
        _id: new Types.ObjectId(fulfilmentUnitId),
        fulfilmentUnitNumber: 'UNIT-901',
        parentOrderId: new Types.ObjectId(orderId),
        fulfilmentStatus: FulfilmentStatus.READY_FOR_DISPATCH,
        statusHistory: [],
        save: vi.fn(async function (this: any) {
          return this;
        }),
      };

      const mockParentOrder: any = {
        _id: new Types.ObjectId(orderId),
        orderNumber: 'THZ-ORD-3003',
        orderStatus: ParentOrderStatus.CONFIRMED,
        statusHistory: [],
        save: vi.fn(async function (this: any) {
          return this;
        }),
      };

      vi.spyOn(FulfilmentUnitModel, 'findById').mockResolvedValue(mockFulfilmentUnit);
      vi.spyOn(OrderModel, 'findById').mockResolvedValue(mockParentOrder);

      const mockSiblingUnits: any[] = [
        {
          _id: new Types.ObjectId(fulfilmentUnitId),
          fulfilmentStatus: FulfilmentStatus.DISPATCHED,
        },
      ];
      vi.spyOn(FulfilmentUnitModel, 'find').mockImplementation(() =>
        createMockQuery(mockSiblingUnits),
      );

      const legacyAuditId = new Types.ObjectId();
      const legacyCreateSpy = vi.spyOn(OrderAuditLogModel, 'create').mockResolvedValue([
        {
          _id: legacyAuditId,
          orderId: mockParentOrder._id,
          fulfilmentUnitId: mockFulfilmentUnit._id,
          action: 'FULFILMENT_STATUS_UPDATED',
        },
      ] as any);

      const canonicalRecordSpy = vi
        .spyOn(AuditLogService, 'recordEvent')
        .mockResolvedValue({} as any);

      await service.updateFulfilmentStatus(
        fulfilmentUnitId,
        FulfilmentStatus.DISPATCHED,
        mockPrincipal,
        'Consignment picked up and dispatched to site',
        { ip: '172.16.0.4', userAgent: 'WarehouseTerminal/3.0' },
      );

      // Verify legacy write received session
      expect(legacyCreateSpy).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            orderId: mockParentOrder._id,
            fulfilmentUnitId: mockFulfilmentUnit._id,
            action: 'FULFILMENT_STATUS_UPDATED',
            reason: 'Consignment picked up and dispatched to site',
          }),
        ]),
        { session: mockSession },
      );

      // Verify canonical write targets FULFILMENT_UNIT with parent ORDER reference
      expect(canonicalRecordSpy).toHaveBeenCalledWith(
        {
          action: 'FULFILMENT_STATUS_UPDATED',
          actor: {
            id: mockPrincipal.id,
            type: 'STAFF',
            role: 'OPS_MANAGER',
            email: 'order.admin@thehomez.in',
          },
          target: {
            entityType: 'FULFILMENT_UNIT',
            entityId: fulfilmentUnitId,
            parentEntityType: 'ORDER',
            parentEntityId: orderId,
            label: 'UNIT-901 (Order: THZ-ORD-3003)',
          },
          reason: 'Consignment picked up and dispatched to site',
          changes: [
            {
              field: 'fulfilmentStatus',
              oldValue: FulfilmentStatus.READY_FOR_DISPATCH,
              newValue: FulfilmentStatus.DISPATCHED,
            },
            {
              field: 'parentOrderStatus',
              oldValue: ParentOrderStatus.CONFIRMED,
              newValue: ParentOrderStatus.PARTIALLY_FULFILLED,
            },
          ],
          metadata: {
            ipAddress: '172.16.0.4',
            userAgent: 'WarehouseTerminal/3.0',
          },
          source: {
            collection: 'order_audit_logs',
            id: legacyAuditId.toString(),
          },
        },
        { session: mockSession },
      );

      expect(transactionCommitted).toBe(true);
      expect(transactionAborted).toBe(false);
    });

    it('aborts the transaction when canonical audit recording fails in updateFulfilmentStatus', async () => {
      const mockFulfilmentUnit: any = {
        _id: new Types.ObjectId(fulfilmentUnitId),
        fulfilmentUnitNumber: 'UNIT-901',
        parentOrderId: new Types.ObjectId(orderId),
        fulfilmentStatus: FulfilmentStatus.READY_FOR_DISPATCH,
        statusHistory: [],
        save: vi.fn(),
      };

      const mockParentOrder: any = {
        _id: new Types.ObjectId(orderId),
        orderNumber: 'THZ-ORD-3003',
        orderStatus: ParentOrderStatus.CONFIRMED,
        statusHistory: [],
        save: vi.fn(),
      };

      vi.spyOn(FulfilmentUnitModel, 'findById').mockResolvedValue(mockFulfilmentUnit);
      vi.spyOn(OrderModel, 'findById').mockResolvedValue(mockParentOrder);
      vi.spyOn(FulfilmentUnitModel, 'find').mockImplementation(() =>
        createMockQuery([]),
      );

      vi.spyOn(OrderAuditLogModel, 'create').mockResolvedValue([
        { _id: new Types.ObjectId() },
      ] as any);

      vi.spyOn(AuditLogService, 'recordEvent').mockRejectedValue(
        new Error('CANONICAL_LOG_FAILED'),
      );

      await expect(
        service.updateFulfilmentStatus(
          fulfilmentUnitId,
          FulfilmentStatus.DISPATCHED,
          mockPrincipal,
          'Dispatch override',
        ),
      ).rejects.toThrow('CANONICAL_LOG_FAILED');

      expect(transactionAborted).toBe(true);
      expect(transactionCommitted).toBe(false);
    });
  });

  describe('4. Business Validation and Guard Preservation', () => {
    it('preserves cancellation reason length guards without invoking audit or transactions', async () => {
      await expect(
        service.cancelOrder(orderId, mockPrincipal, 'tiny'),
      ).rejects.toThrow(/minimum 5 characters/);

      expect(mongoose.startSession).not.toHaveBeenCalled();
    });

    it('preserves invalid fulfilment status transition guards without invoking audit or transactions', async () => {
      const mockFulfilmentUnit: any = {
        _id: new Types.ObjectId(fulfilmentUnitId),
        fulfilmentStatus: FulfilmentStatus.DELIVERED,
      };

      vi.spyOn(FulfilmentUnitModel, 'findById').mockResolvedValue(mockFulfilmentUnit);

      await expect(
        service.updateFulfilmentStatus(
          fulfilmentUnitId,
          FulfilmentStatus.DISPATCHED,
          mockPrincipal,
          'Illegal transition from delivered',
        ),
      ).rejects.toThrow(/terminal DELIVERED status cannot undergo further transitions/);

      expect(mongoose.startSession).not.toHaveBeenCalled();
    });
  });
});
