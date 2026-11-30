import { Types } from 'mongoose';
import {
  ParentOrderStatus,
  FulfilmentStatus,
  PaymentStatus,
  PERMITTED_FULFILMENT_TRANSITIONS,
  type IAdminOrderListItemDto,
  type IAdminOrderDetailDto,
  type IAdminFulfilmentUnitDto,
  type IAdminOrderQuery,
  type IAdminOrderAuditLogDto,
  type IUserPrincipal,
} from '@thehomez/shared-types';
import { OrderModel } from '../../models/order.model.js';
import { FulfilmentUnitModel } from '../../models/fulfilment-unit.model.js';
import { OrderAuditLogModel } from '../../models/order-audit-log.model.js';
import { PartnerModel } from '../../models/partner.model.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { withTransaction } from '../../database/transaction.js';
import { logger } from '../../logger/logger.js';
import { AdminOrderError } from './admin-order.errors.js';
import type { AuditFieldChange } from '@thehomez/shared-types';

function escapeRegex(text: string): string {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

export class AdminOrderService {
  /**
   * List orders with server-side pagination, search, and multi-field filtering
   */
  public async listOrders(query: IAdminOrderQuery = {}): Promise<{
    items: IAdminOrderListItemDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {};

    // Status filters
    if (query.orderStatus) {
      filter.orderStatus = query.orderStatus;
    }
    if (query.paymentStatus) {
      filter.paymentStatus = query.paymentStatus;
    }
    if (query.customerId && Types.ObjectId.isValid(query.customerId)) {
      filter.customerId = new Types.ObjectId(query.customerId);
    }
    if (query.serviceAreaId && Types.ObjectId.isValid(query.serviceAreaId)) {
      filter.serviceAreaId = new Types.ObjectId(query.serviceAreaId);
    }

    // Partner filter: find parent orders containing at least one sub-order for this partner
    if (query.partnerId && Types.ObjectId.isValid(query.partnerId)) {
      const matchingUnits = await FulfilmentUnitModel.find(
        { partnerId: new Types.ObjectId(query.partnerId) },
        { parentOrderId: 1 },
      ).lean();
      const parentIds = matchingUnits.map((u) => u.parentOrderId);
      filter._id = { $in: parentIds };
    }

    // Date range filter
    if (query.startDate || query.endDate) {
      const dateFilter: Record<string, Date> = {};
      if (query.startDate) {
        dateFilter.$gte = new Date(query.startDate);
      }
      if (query.endDate) {
        dateFilter.$lte = new Date(query.endDate);
      }
      filter.createdAt = dateFilter;
    }

    // Text search on orderNumber, customer name, customer phone
    if (query.search && query.search.trim().length > 0) {
      const sanitized = escapeRegex(query.search.trim());
      const searchRegex = new RegExp(sanitized, 'i');
      filter.$or = [
        { orderNumber: searchRegex },
        { 'customerSnapshot.name': searchRegex },
        { 'customerSnapshot.phone': searchRegex },
        { 'deliveryAddressSnapshot.recipientName': searchRegex },
        { 'deliveryAddressSnapshot.phone': searchRegex },
      ];
    }

    // Sort order
    const sortField = query.sortBy || 'createdAt';
    const sortDirection = query.sortOrder === 'asc' ? 1 : -1;
    const sortOptions: Record<string, 1 | -1> = { [sortField]: sortDirection };

    const [orders, total] = await Promise.all([
      OrderModel.find(filter).sort(sortOptions).skip(skip).limit(limit).lean(),
      OrderModel.countDocuments(filter),
    ]);

    const items: IAdminOrderListItemDto[] = orders.map((order) => this.mapOrderToListItem(order));

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Get complete order details with child fulfilment units, partner metadata, and audit logs
   */
  public async getOrderById(orderId: string): Promise<IAdminOrderDetailDto> {
    const isObjectId = Types.ObjectId.isValid(orderId);
    const filter = isObjectId ? { _id: new Types.ObjectId(orderId) } : { orderNumber: orderId.toUpperCase() };

    const order = await OrderModel.findOne(filter).lean();
    if (!order) {
      throw new AdminOrderError(`Order not found: ${orderId}`, 'ORDER_NOT_FOUND', 404);
    }

    // Fetch child fulfilment units
    const fulfilmentUnits = await FulfilmentUnitModel.find({
      parentOrderId: order._id,
    })
      .sort({ createdAt: 1 })
      .lean();

    // Fetch partner details for partner names
    const partnerIds = fulfilmentUnits.map((u) => u.partnerId);
    const partners = await PartnerModel.find(
      { _id: { $in: partnerIds } },
      { _id: 1, businessName: 1, legalName: 1 },
    ).lean();

    const partnerMap = new Map(
      partners.map((p) => [p._id.toString(), p.businessName || p.legalName || 'Unknown Partner']),
    );

    const fulfilmentUnitDtos: IAdminFulfilmentUnitDto[] = fulfilmentUnits.map((unit) => ({
      id: unit._id.toString(),
      fulfilmentUnitNumber: unit.fulfilmentUnitNumber,
      parentOrderId: unit.parentOrderId.toString(),
      partnerId: unit.partnerId.toString(),
      partnerName: partnerMap.get(unit.partnerId.toString()) || 'Unknown Partner',
      partnerBusinessName: partnerMap.get(unit.partnerId.toString()) || 'Unknown Partner',
      deliveryMode: unit.deliveryMode,
      items: unit.items,
      subtotalPaise: unit.subtotalPaise,
      deliveryFeePaise: unit.deliveryFeePaise,
      totalPaise: unit.totalPaise,
      fulfilmentStatus: unit.fulfilmentStatus,
      statusHistory: (unit.statusHistory || []).map((h) => ({
        status: h.status,
        changedBy: h.changedBy,
        timestamp: h.timestamp instanceof Date ? h.timestamp.toISOString() : String(h.timestamp),
        reason: h.reason,
      })),
      createdAt: unit.createdAt.toISOString(),
      updatedAt: unit.updatedAt.toISOString(),
    }));

    // Fetch order audit logs
    const auditLogs = await OrderAuditLogModel.find({ orderId: order._id })
      .sort({ createdAt: -1 })
      .lean();

    const auditLogDtos: IAdminOrderAuditLogDto[] = auditLogs.map((log) => ({
      id: log._id.toString(),
      orderId: log.orderId.toString(),
      fulfilmentUnitId: log.fulfilmentUnitId ? log.fulfilmentUnitId.toString() : null,
      action: log.action,
      actorId: log.actorId.toString(),
      actorEmail: log.actorEmail,
      actorRole: log.actorRole,
      reason: log.reason,
      previousState: log.previousState,
      newState: log.newState,
      ipAddress: log.ipAddress,
      createdAt: log.createdAt.toISOString(),
    }));

    const baseDto = this.mapOrderToListItem(order);

    return {
      ...baseDto,
      items: order.items,
      fulfilmentUnits: fulfilmentUnitDtos,
      statusHistory: (order.statusHistory || []).map((h) => ({
        status: h.status,
        changedBy: h.changedBy,
        timestamp: h.timestamp instanceof Date ? h.timestamp.toISOString() : String(h.timestamp),
        reason: h.reason,
      })),
      paymentDetails: order.paymentDetails
        ? {
            gateway: order.paymentDetails.gateway,
            gatewayOrderId: order.paymentDetails.gatewayOrderId,
            gatewayPaymentId: order.paymentDetails.gatewayPaymentId,
            amountPaise: order.paymentDetails.amountPaise,
            status: order.paymentDetails.status,
            paidAt: order.paymentDetails.paidAt
              ? new Date(order.paymentDetails.paidAt).toISOString()
              : undefined,
          }
        : undefined,
      auditLogs: auditLogDtos,
    };
  }

  /**
   * Cancel an order administratively (BR-013, FR-ADM-004)
   * Atomically transitions parent order and all active child sub-orders to CANCELLED.
   */
  public async cancelOrder(
    orderId: string,
    principal: IUserPrincipal,
    reason: string,
    reqMeta?: { ip?: string; userAgent?: string },
  ): Promise<IAdminOrderDetailDto> {
    const trimmedReason = reason.trim();
    if (!trimmedReason || trimmedReason.length < 5) {
      throw new AdminOrderError(
        'A substantive cancellation reason (minimum 5 characters) is required',
        'CANCELLATION_REASON_REQUIRED',
        400,
      );
    }
    if (trimmedReason.length > 500) {
      throw new AdminOrderError(
        'Cancellation reason cannot exceed 500 characters',
        'CANCELLATION_REASON_TOO_LONG',
        400,
      );
    }

    if (!Types.ObjectId.isValid(orderId)) {
      throw new AdminOrderError(`Invalid order ID format: ${orderId}`, 'INVALID_ORDER_ID', 400);
    }
    const orderObjectId = new Types.ObjectId(orderId);

    const order = await OrderModel.findById(orderObjectId);
    if (!order) {
      throw new AdminOrderError(`Order not found: ${orderId}`, 'ORDER_NOT_FOUND', 404);
    }

    if (order.orderStatus === ParentOrderStatus.CANCELLED) {
      throw new AdminOrderError('Order is already cancelled', 'ORDER_ALREADY_CANCELLED', 400);
    }

    if (order.orderStatus === ParentOrderStatus.FULFILLED) {
      throw new AdminOrderError(
        'Completed orders in terminal FULFILLED status cannot be cancelled',
        'ORDER_CANNOT_BE_CANCELLED',
        400,
      );
    }

    // Verify no child fulfilment units are completed (DELIVERED) or returned (RETURNED)
    const childUnits = await FulfilmentUnitModel.find({ parentOrderId: order._id }).lean();
    const completedOrReturnedUnits = childUnits.filter(
      (u) =>
        u.fulfilmentStatus === FulfilmentStatus.DELIVERED ||
        u.fulfilmentStatus === FulfilmentStatus.RETURNED,
    );
    if (completedOrReturnedUnits.length > 0) {
      const statuses = [...new Set(completedOrReturnedUnits.map((u) => u.fulfilmentStatus))].join(', ');
      throw new AdminOrderError(
        `Cannot cancel order with completed or returned sub-orders in ${statuses} status. Orders containing delivered or returned units cannot be cancelled as a whole.`,
        'ORDER_CANNOT_BE_CANCELLED_WITH_COMPLETED_OR_RETURNED_UNITS',
        400,
      );
    }

    // Verify no child fulfilment units are in-flight (Phase 2 operational boundary)
    const inFlightUnits = childUnits.filter(
      (u) =>
        u.fulfilmentStatus === FulfilmentStatus.DISPATCHED ||
        u.fulfilmentStatus === FulfilmentStatus.FAILED_DELIVERY,
    );
    if (inFlightUnits.length > 0) {
      const inFlightStatuses = [...new Set(inFlightUnits.map((u) => u.fulfilmentStatus))].join(', ');
      throw new AdminOrderError(
        `Cannot cancel order with in-flight sub-orders in ${inFlightStatuses} status. In-flight order cancellation is deferred to Phase 2 operational policy.`,
        'ORDER_IN_FLIGHT_CANNOT_BE_CANCELLED',
        400,
      );
    }

    const previousOrderState = {
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
    };

    const actorIdentity = principal.email || principal.id;
    const actorRole = principal.roles?.[0] || 'ADMIN';
    const now = new Date();

    await withTransaction(async (session) => {
      // 1. Transactional guard: Query all child units using this transaction session
      const childUnitsInTxn = await FulfilmentUnitModel.find({ parentOrderId: order._id })
        .session(session)
        .lean();

      const completedOrReturnedInTxn = childUnitsInTxn.filter(
        (u) =>
          u.fulfilmentStatus === FulfilmentStatus.DELIVERED ||
          u.fulfilmentStatus === FulfilmentStatus.RETURNED,
      );
      if (completedOrReturnedInTxn.length > 0) {
        const statuses = [...new Set(completedOrReturnedInTxn.map((u) => u.fulfilmentStatus))].join(', ');
        throw new AdminOrderError(
          `Cannot cancel order with completed or returned sub-orders in ${statuses} status. Orders containing delivered or returned units cannot be cancelled as a whole.`,
          'ORDER_CANNOT_BE_CANCELLED_WITH_COMPLETED_OR_RETURNED_UNITS',
          400,
        );
      }

      const inFlightInTxn = childUnitsInTxn.filter(
        (u) =>
          u.fulfilmentStatus === FulfilmentStatus.DISPATCHED ||
          u.fulfilmentStatus === FulfilmentStatus.FAILED_DELIVERY,
      );
      if (inFlightInTxn.length > 0) {
        const inFlightStatuses = [...new Set(inFlightInTxn.map((u) => u.fulfilmentStatus))].join(', ');
        throw new AdminOrderError(
          `Cannot cancel order with in-flight sub-orders in ${inFlightStatuses} status. In-flight order cancellation is deferred to Phase 2 operational policy.`,
          'ORDER_IN_FLIGHT_CANNOT_BE_CANCELLED',
          400,
        );
      }

      // 2. Update parent order status
      order.orderStatus = ParentOrderStatus.CANCELLED;
      order.cancellationReason = trimmedReason;
      order.cancelledAt = now;
      order.cancelledBy = actorIdentity;

      // If payment was completed, set to REFUND_PENDING for finance reconciliation
      if (order.paymentStatus === PaymentStatus.PAID) {
        order.paymentStatus = PaymentStatus.REFUND_PENDING;
      }

      order.statusHistory.push({
        status: ParentOrderStatus.CANCELLED,
        changedBy: actorIdentity,
        timestamp: now,
        reason: trimmedReason,
      });

      await order.save({ session });

      // 2. Cancel all active child fulfilment units (preserve completed DELIVERED, voided CANCELLED, and restocked RETURNED)
      const activeUnits = await FulfilmentUnitModel.find({
        parentOrderId: order._id,
        fulfilmentStatus: {
          $nin: [
            FulfilmentStatus.DELIVERED,
            FulfilmentStatus.CANCELLED,
            FulfilmentStatus.RETURNED,
          ],
        },
      }).session(session);

      for (const unit of activeUnits) {
        unit.fulfilmentStatus = FulfilmentStatus.CANCELLED;
        unit.cancellationReason = trimmedReason;
        unit.cancelledAt = now;
        unit.cancelledBy = actorIdentity;
        unit.statusHistory.push({
          status: FulfilmentStatus.CANCELLED,
          changedBy: actorIdentity,
          timestamp: now,
          reason: trimmedReason,
        });
        await unit.save({ session });
      }

      // 3. Write immutable audit log
      const [legacyAudit] = await OrderAuditLogModel.create(
        [
          {
            orderId: order._id,
            action: 'ORDER_CANCELLED',
            actorId: new Types.ObjectId(principal.id),
            actorEmail: actorIdentity,
            actorRole,
            reason: trimmedReason,
            previousState: previousOrderState,
            newState: {
              orderStatus: order.orderStatus,
              paymentStatus: order.paymentStatus,
              affectedFulfilmentUnitsCount: activeUnits.length,
            },
            ipAddress: reqMeta?.ip || null,
            userAgent: reqMeta?.userAgent || null,
          },
        ],
        { session },
      );

      if (!legacyAudit) {
        throw new AdminOrderError(
          'Failed to record legacy order audit log',
          'LEGACY_AUDIT_CREATION_FAILED',
          500,
        );
      }

      // Record canonical audit event in audit_logs
      await AuditLogService.recordEvent(
        {
          action: 'ORDER_CANCELLED',
          actor: {
            id: principal.id,
            type: 'STAFF',
            role: principal.roles?.[0] || 'STAFF',
            email: principal.email || null,
          },
          target: {
            entityType: 'ORDER',
            entityId: order._id.toString(),
            label: order.orderNumber,
          },
          reason: trimmedReason,
          changes: [
            {
              field: 'orderStatus',
              oldValue: previousOrderState.orderStatus,
              newValue: order.orderStatus,
            },
            {
              field: 'paymentStatus',
              oldValue: previousOrderState.paymentStatus,
              newValue: order.paymentStatus,
            },
            {
              field: 'affectedFulfilmentUnitsCount',
              oldValue: 0,
              newValue: activeUnits.length,
            },
          ],
          metadata: {
            ipAddress: reqMeta?.ip || null,
            userAgent: reqMeta?.userAgent || null,
          },
          source: {
            collection: 'order_audit_logs',
            id: legacyAudit._id.toString(),
          },
        },
        { session },
      );
    });

    logger.info(
      { orderId, orderNumber: order.orderNumber, actor: actorIdentity },
      'Order cancelled successfully by administrator',
    );

    return this.getOrderById(orderId);
  }

  /**
   * Reassign a fulfilment unit to another active eligible partner (FR-ADM-004)
   */
  public async reassignPartner(
    fulfilmentUnitId: string,
    newPartnerId: string,
    principal: IUserPrincipal,
    reason: string,
    reqMeta?: { ip?: string; userAgent?: string },
  ): Promise<IAdminOrderDetailDto> {
    const trimmedReason = reason.trim();
    if (!trimmedReason || trimmedReason.length < 5) {
      throw new AdminOrderError(
        'A substantive reassignment reason (minimum 5 characters) is required',
        'REASSIGNMENT_REASON_REQUIRED',
        400,
      );
    }
    if (trimmedReason.length > 500) {
      throw new AdminOrderError(
        'Reassignment reason cannot exceed 500 characters',
        'REASSIGNMENT_REASON_TOO_LONG',
        400,
      );
    }

    if (!Types.ObjectId.isValid(fulfilmentUnitId)) {
      throw new AdminOrderError(
        `Invalid fulfilment unit ID format: ${fulfilmentUnitId}`,
        'INVALID_FULFILMENT_UNIT_ID',
        400,
      );
    }
    if (!Types.ObjectId.isValid(newPartnerId)) {
      throw new AdminOrderError(
        `Invalid new partner ID format: ${newPartnerId}`,
        'INVALID_PARTNER_ID',
        400,
      );
    }

    const unitObjectId = new Types.ObjectId(fulfilmentUnitId);
    const newPartnerObjectId = new Types.ObjectId(newPartnerId);

    const fulfilmentUnit = await FulfilmentUnitModel.findById(unitObjectId);
    if (!fulfilmentUnit) {
      throw new AdminOrderError(
        `Fulfilment unit not found: ${fulfilmentUnitId}`,
        'FULFILMENT_UNIT_NOT_FOUND',
        404,
      );
    }

    if (
      fulfilmentUnit.fulfilmentStatus === FulfilmentStatus.DELIVERED ||
      fulfilmentUnit.fulfilmentStatus === FulfilmentStatus.CANCELLED ||
      fulfilmentUnit.fulfilmentStatus === FulfilmentStatus.RETURNED
    ) {
      throw new AdminOrderError(
        `Cannot reassign a sub-order in ${fulfilmentUnit.fulfilmentStatus} status`,
        'FULFILMENT_UNIT_CANNOT_BE_REASSIGNED',
        400,
      );
    }

    if (
      fulfilmentUnit.fulfilmentStatus === FulfilmentStatus.DISPATCHED ||
      fulfilmentUnit.fulfilmentStatus === FulfilmentStatus.FAILED_DELIVERY
    ) {
      throw new AdminOrderError(
        `Cannot reassign a sub-order in ${fulfilmentUnit.fulfilmentStatus} status. Reassignment following dispatch or failed delivery is not authorized.`,
        'FULFILMENT_UNIT_CANNOT_BE_REASSIGNED',
        400,
      );
    }

    if (fulfilmentUnit.partnerId.equals(newPartnerObjectId)) {
      throw new AdminOrderError(
        'Target partner is already assigned to this fulfilment unit',
        'SAME_PARTNER_ASSIGNMENT',
        400,
      );
    }

    // Verify target partner is ACTIVE
    const newPartner = await PartnerModel.findById(newPartnerObjectId);
    if (!newPartner || newPartner.status !== 'ACTIVE') {
      throw new AdminOrderError(
        'Target partner does not exist or is not in ACTIVE status',
        'PARTNER_NOT_ELIGIBLE',
        400,
      );
    }

    // Load parent order to verify service area eligibility
    const parentOrder = await OrderModel.findById(fulfilmentUnit.parentOrderId);
    if (!parentOrder) {
      throw new AdminOrderError('Parent order not found', 'ORDER_NOT_FOUND', 404);
    }

    const partnerServiceAreas = (newPartner.serviceAreaIds || []).map((sa: Types.ObjectId) =>
      sa.toString(),
    );
    const requiredArea = parentOrder.serviceAreaId.toString();

    if (!partnerServiceAreas.includes(requiredArea)) {
      throw new AdminOrderError(
        `Target partner does not service the destination area (${parentOrder.serviceAreaSnapshot.name})`,
        'PARTNER_OUTSIDE_SERVICE_AREA',
        400,
      );
    }

    const previousState = {
      partnerId: fulfilmentUnit.partnerId.toString(),
      fulfilmentStatus: fulfilmentUnit.fulfilmentStatus,
    };

    const actorIdentity = principal.email || principal.id;
    const actorRole = principal.roles?.[0] || 'ADMIN';
    const now = new Date();

    await withTransaction(async (session) => {
      fulfilmentUnit.reassignedFromPartnerId = fulfilmentUnit.partnerId;
      fulfilmentUnit.partnerId = newPartnerObjectId;
      fulfilmentUnit.reassignmentReason = trimmedReason;
      fulfilmentUnit.reassignedAt = now;
      fulfilmentUnit.fulfilmentStatus = FulfilmentStatus.ASSIGNED;
      fulfilmentUnit.statusHistory.push({
        status: FulfilmentStatus.ASSIGNED,
        changedBy: actorIdentity,
        timestamp: now,
        reason: `Reassigned to partner ${newPartner.businessName}: ${trimmedReason}`,
      });

      await fulfilmentUnit.save({ session });

      // Audit log
      const [legacyAudit] = await OrderAuditLogModel.create(
        [
          {
            orderId: parentOrder._id,
            fulfilmentUnitId: fulfilmentUnit._id,
            action: 'PARTNER_REASSIGNED',
            actorId: new Types.ObjectId(principal.id),
            actorEmail: actorIdentity,
            actorRole,
            reason: trimmedReason,
            previousState,
            newState: {
              partnerId: newPartnerObjectId.toString(),
              partnerBusinessName: newPartner.businessName,
              fulfilmentStatus: fulfilmentUnit.fulfilmentStatus,
            },
            ipAddress: reqMeta?.ip || null,
            userAgent: reqMeta?.userAgent || null,
          },
        ],
        { session },
      );

      if (!legacyAudit) {
        throw new AdminOrderError(
          'Failed to record legacy order audit log',
          'LEGACY_AUDIT_CREATION_FAILED',
          500,
        );
      }

      const reassignChanges: AuditFieldChange[] = [
        {
          field: 'partnerId',
          oldValue: previousState.partnerId,
          newValue: newPartnerObjectId.toString(),
        },
        {
          field: 'partnerBusinessName',
          oldValue: null,
          newValue: newPartner.businessName,
        },
      ];

      if (previousState.fulfilmentStatus !== fulfilmentUnit.fulfilmentStatus) {
        reassignChanges.push({
          field: 'fulfilmentStatus',
          oldValue: previousState.fulfilmentStatus,
          newValue: fulfilmentUnit.fulfilmentStatus,
        });
      }

      // Record canonical audit event in audit_logs
      await AuditLogService.recordEvent(
        {
          action: 'PARTNER_REASSIGNED',
          actor: {
            id: principal.id,
            type: 'STAFF',
            role: principal.roles?.[0] || 'STAFF',
            email: principal.email || null,
          },
          target: {
            entityType: 'ORDER',
            entityId: parentOrder._id.toString(),
            label: `Order ${parentOrder.orderNumber} (Unit: ${fulfilmentUnit.fulfilmentUnitNumber})`,
          },
          reason: trimmedReason,
          changes: reassignChanges,
          metadata: {
            ipAddress: reqMeta?.ip || null,
            userAgent: reqMeta?.userAgent || null,
          },
          source: {
            collection: 'order_audit_logs',
            id: legacyAudit._id.toString(),
          },
        },
        { session },
      );
    });

    logger.info(
      {
        fulfilmentUnitNumber: fulfilmentUnit.fulfilmentUnitNumber,
        newPartnerId: newPartner._id.toString(),
        actor: actorIdentity,
      },
      'Sub-order successfully reassigned to new partner',
    );

    return this.getOrderById(parentOrder._id.toString());
  }

  /**
   * Update fulfilment status directly (administrative lifecycle override with audit)
   */
  public async updateFulfilmentStatus(
    fulfilmentUnitId: string,
    newStatus: FulfilmentStatus,
    principal: IUserPrincipal,
    reason: string,
    reqMeta?: { ip?: string; userAgent?: string },
  ): Promise<IAdminOrderDetailDto> {
    const trimmedReason = reason.trim();
    if (!trimmedReason || trimmedReason.length < 5) {
      throw new AdminOrderError(
        'A substantive reason (minimum 5 characters) is required for status updates',
        'STATUS_UPDATE_REASON_REQUIRED',
        400,
      );
    }
    if (trimmedReason.length > 500) {
      throw new AdminOrderError(
        'Reason cannot exceed 500 characters',
        'REASON_TOO_LONG',
        400,
      );
    }

    if (!Types.ObjectId.isValid(fulfilmentUnitId)) {
      throw new AdminOrderError(
        `Invalid fulfilment unit ID format: ${fulfilmentUnitId}`,
        'INVALID_FULFILMENT_UNIT_ID',
        400,
      );
    }

    const unitObjectId = new Types.ObjectId(fulfilmentUnitId);
    const fulfilmentUnit = await FulfilmentUnitModel.findById(unitObjectId);
    if (!fulfilmentUnit) {
      throw new AdminOrderError(
        `Fulfilment unit not found: ${fulfilmentUnitId}`,
        'FULFILMENT_UNIT_NOT_FOUND',
        404,
      );
    }

    if (fulfilmentUnit.fulfilmentStatus === newStatus) {
      throw new AdminOrderError(
        `Fulfilment unit is already in status: ${newStatus}`,
        'STATUS_ALREADY_SET',
        400,
      );
    }

    const permittedNext = PERMITTED_FULFILMENT_TRANSITIONS[fulfilmentUnit.fulfilmentStatus] || [];

    if (permittedNext.length === 0) {
      throw new AdminOrderError(
        `Sub-orders in terminal ${fulfilmentUnit.fulfilmentStatus} status cannot undergo further transitions`,
        'TERMINAL_STATUS_CANNOT_BE_CHANGED',
        400,
      );
    }

    if (!permittedNext.includes(newStatus)) {
      throw new AdminOrderError(
        `Transition from ${fulfilmentUnit.fulfilmentStatus} to ${newStatus} is not permitted. Permitted next statuses: ${permittedNext.join(', ')}`,
        'INVALID_FULFILMENT_STATUS_TRANSITION',
        400,
      );
    }

    const parentOrder = await OrderModel.findById(fulfilmentUnit.parentOrderId);
    if (!parentOrder) {
      throw new AdminOrderError('Parent order not found', 'ORDER_NOT_FOUND', 404);
    }

    const previousState = {
      fulfilmentStatus: fulfilmentUnit.fulfilmentStatus,
      parentOrderStatus: parentOrder.orderStatus,
    };

    const actorIdentity = principal.email || principal.id;
    const actorRole = principal.roles?.[0] || 'ADMIN';
    const now = new Date();

    await withTransaction(async (session) => {
      fulfilmentUnit.fulfilmentStatus = newStatus;
      fulfilmentUnit.statusHistory.push({
        status: newStatus,
        changedBy: actorIdentity,
        timestamp: now,
        reason: trimmedReason,
      });

      await fulfilmentUnit.save({ session });

      // Automatic parent order status calculation
      const allUnits = await FulfilmentUnitModel.find({
        parentOrderId: parentOrder._id,
      }).session(session);

      const allDelivered = allUnits.every(
        (u) =>
          (u._id.equals(fulfilmentUnit._id) ? newStatus : u.fulfilmentStatus) ===
          FulfilmentStatus.DELIVERED,
      );
      const allCancelled = allUnits.every(
        (u) =>
          (u._id.equals(fulfilmentUnit._id) ? newStatus : u.fulfilmentStatus) ===
          FulfilmentStatus.CANCELLED,
      );
      const anyDispatchedOrDelivered = allUnits.some((u) => {
        const s = u._id.equals(fulfilmentUnit._id) ? newStatus : u.fulfilmentStatus;
        return s === FulfilmentStatus.DISPATCHED || s === FulfilmentStatus.DELIVERED;
      });

      let calculatedParentStatus: ParentOrderStatus | null = null;
      if (allDelivered) {
        calculatedParentStatus = ParentOrderStatus.FULFILLED;
      } else if (allCancelled) {
        calculatedParentStatus = ParentOrderStatus.CANCELLED;
      } else if (anyDispatchedOrDelivered && parentOrder.orderStatus !== ParentOrderStatus.FULFILLED) {
        calculatedParentStatus = ParentOrderStatus.PARTIALLY_FULFILLED;
      }

      if (calculatedParentStatus && parentOrder.orderStatus !== calculatedParentStatus) {
        parentOrder.orderStatus = calculatedParentStatus;
        parentOrder.statusHistory.push({
          status: calculatedParentStatus,
          changedBy: actorIdentity,
          timestamp: now,
          reason: `Automatic state progression based on unit ${fulfilmentUnit.fulfilmentUnitNumber}: ${trimmedReason}`,
        });
        await parentOrder.save({ session });
      }

      // Audit log
      const [legacyAudit] = await OrderAuditLogModel.create(
        [
          {
            orderId: parentOrder._id,
            fulfilmentUnitId: fulfilmentUnit._id,
            action: 'FULFILMENT_STATUS_UPDATED',
            actorId: new Types.ObjectId(principal.id),
            actorEmail: actorIdentity,
            actorRole,
            reason: trimmedReason,
            previousState,
            newState: {
              fulfilmentStatus: newStatus,
              parentOrderStatus: parentOrder.orderStatus,
            },
            ipAddress: reqMeta?.ip || null,
            userAgent: reqMeta?.userAgent || null,
          },
        ],
        { session },
      );

      if (!legacyAudit) {
        throw new AdminOrderError(
          'Failed to record legacy order audit log',
          'LEGACY_AUDIT_CREATION_FAILED',
          500,
        );
      }

      const statusChanges: AuditFieldChange[] = [
        {
          field: 'fulfilmentStatus',
          oldValue: previousState.fulfilmentStatus,
          newValue: newStatus,
        },
      ];

      if (parentOrder.orderStatus !== previousState.parentOrderStatus) {
        statusChanges.push({
          field: 'parentOrderStatus',
          oldValue: previousState.parentOrderStatus,
          newValue: parentOrder.orderStatus,
        });
      }

      // Record canonical audit event in audit_logs
      await AuditLogService.recordEvent(
        {
          action: 'FULFILMENT_STATUS_UPDATED',
          actor: {
            id: principal.id,
            type: 'STAFF',
            role: principal.roles?.[0] || 'STAFF',
            email: principal.email || null,
          },
          target: {
            entityType: 'FULFILMENT_UNIT',
            entityId: fulfilmentUnit._id.toString(),
            parentEntityType: 'ORDER',
            parentEntityId: parentOrder._id.toString(),
            label: `${fulfilmentUnit.fulfilmentUnitNumber} (Order: ${parentOrder.orderNumber})`,
          },
          reason: trimmedReason,
          changes: statusChanges,
          metadata: {
            ipAddress: reqMeta?.ip || null,
            userAgent: reqMeta?.userAgent || null,
          },
          source: {
            collection: 'order_audit_logs',
            id: legacyAudit._id.toString(),
          },
        },
        { session },
      );
    });

    logger.info(
      {
        fulfilmentUnitNumber: fulfilmentUnit.fulfilmentUnitNumber,
        newStatus,
        parentOrderStatus: parentOrder.orderStatus,
        actor: actorIdentity,
      },
      'Fulfilment status updated successfully',
    );

    return this.getOrderById(parentOrder._id.toString());
  }

  private mapOrderToListItem(order: any): IAdminOrderListItemDto {
    return {
      id: order._id.toString(),
      orderNumber: order.orderNumber,
      customerId: order.customerId.toString(),
      customerName: order.customerSnapshot.name,
      customerPhone: order.customerSnapshot.phone,
      customerSegment: order.customerSegment,
      deliveryAddress: order.deliveryAddressSnapshot,
      serviceAreaId: order.serviceAreaId.toString(),
      serviceAreaName: order.serviceAreaSnapshot?.name,
      itemCount: order.items?.length || 0,
      fulfilmentUnitCount: order.fulfilmentUnitIds?.length || 0,
      materialSubtotalPaise: order.materialSubtotalPaise,
      deliveryFeePaise: order.deliveryFeePaise || 0,
      taxTotalPaise: order.taxTotalPaise || 0,
      grandTotalPaise: order.grandTotalPaise,
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      createdAt: order.createdAt instanceof Date ? order.createdAt.toISOString() : String(order.createdAt),
      updatedAt: order.updatedAt instanceof Date ? order.updatedAt.toISOString() : String(order.updatedAt),
    };
  }
}

export const adminOrderService = new AdminOrderService();
