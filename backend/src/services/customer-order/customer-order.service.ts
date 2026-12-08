import { Types } from 'mongoose';
import {
  CUSTOMER_ORDER_ERROR_CODES,
  type CustomerOrderListQueryInput,
  type FulfilmentStatus,
  type IAdminOrderLineItem,
  type ICustomerFulfilmentUnitDto,
  type ICustomerOrderDetailDto,
  type ICustomerOrderLineItemDto,
  type ICustomerOrderListItemDto,
  type ICustomerOrderListResponseDto,
} from '@thehomez/shared-types';
import { OrderModel, type IOrderDocument } from '../../models/order.model.js';
import { FulfilmentUnitModel, type IFulfilmentUnitDocument } from '../../models/fulfilment-unit.model.js';
import { PartnerModel } from '../../models/partner.model.js';

export class CustomerOrderError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(message: string, code: string, statusCode = 400) {
    super(message);
    this.name = 'CustomerOrderError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function toSafeLineItem(item: IAdminOrderLineItem): ICustomerOrderLineItemDto {
  return {
    sku: item.sku,
    title: item.title,
    brand: item.brand,
    unitCode: item.unitCode,
    quantityPrecision: item.quantityPrecision,
    quantity: item.quantity,
    unitPricePaise: item.unitPricePaise,
    lineSubtotalPaise: item.lineSubtotalPaise,
    ...(item.taxRatePercentage !== undefined ? { taxRatePercentage: item.taxRatePercentage } : {}),
    ...(item.taxPaise !== undefined ? { taxPaise: item.taxPaise } : {}),
  };
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toListItemDto(
  order: IOrderDocument,
  fulfilmentStatuses: FulfilmentStatus[],
): ICustomerOrderListItemDto {
  const unitCount =
    fulfilmentStatuses.length > 0
      ? fulfilmentStatuses.length
      : Array.isArray(order.fulfilmentUnitIds)
        ? order.fulfilmentUnitIds.length
        : 0;

  return {
    orderNumber: order.orderNumber,
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    ...(order.paymentMethod ? { paymentMethod: order.paymentMethod } : {}),
    currency: order.currency || 'INR',
    itemCount: Array.isArray(order.items) ? order.items.length : 0,
    fulfilmentUnitCount: unitCount,
    fulfilmentStatuses,
    materialSubtotalPaise: order.materialSubtotalPaise,
    deliveryFeePaise: order.deliveryFeePaise,
    taxTotalPaise: order.taxTotalPaise,
    grandTotalPaise: order.grandTotalPaise,
    deliveryCity: order.deliveryAddressSnapshot.city,
    deliveryPincode: order.deliveryAddressSnapshot.pincode,
    createdAt: toIsoString(order.createdAt),
    updatedAt: toIsoString(order.updatedAt),
  };
}

function toFulfilmentUnitDto(
  unit: IFulfilmentUnitDocument,
  partnerMap: Map<string, string>,
): ICustomerFulfilmentUnitDto {
  return {
    fulfilmentUnitNumber: unit.fulfilmentUnitNumber,
    partnerDisplayName: partnerMap.get(unit.partnerId.toString()) || 'Assigned Partner',
    deliveryMode: unit.deliveryMode,
    items: (unit.items || []).map(toSafeLineItem),
    subtotalPaise: unit.subtotalPaise,
    deliveryFeePaise: unit.deliveryFeePaise,
    totalPaise: unit.totalPaise,
    fulfilmentStatus: unit.fulfilmentStatus,
    statusHistory: (unit.statusHistory || []).map((entry) => ({
      status: entry.status,
      timestamp: toIsoString(entry.timestamp),
      ...(entry.reason ? { reason: entry.reason } : {}),
    })),
    ...(unit.cancellationReason ? { cancellationReason: unit.cancellationReason } : {}),
    ...(unit.cancelledAt ? { cancelledAt: toIsoString(unit.cancelledAt) } : {}),
    createdAt: toIsoString(unit.createdAt),
    updatedAt: toIsoString(unit.updatedAt),
  };
}

export class CustomerOrderService {
  public async listOrders(
    customerId: string,
    query: CustomerOrderListQueryInput,
  ): Promise<ICustomerOrderListResponseDto> {
    if (!Types.ObjectId.isValid(customerId)) {
      throw new CustomerOrderError(
        'Authenticated customer identity is required',
        CUSTOMER_ORDER_ERROR_CODES.CUSTOMER_IDENTITY_REQUIRED,
        403,
      );
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(50, Math.max(1, query.limit || 10));
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {
      customerId: new Types.ObjectId(customerId),
    };
    if (query.status) {
      filter.orderStatus = query.status;
    }

    const [orders, total] = await Promise.all([
      OrderModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      OrderModel.countDocuments(filter),
    ]);

    const orderIds = orders.map((o) => o._id);
    const unitStatusesByOrderId = new Map<string, FulfilmentStatus[]>();

    if (orderIds.length > 0) {
      const units = await FulfilmentUnitModel.find(
        { parentOrderId: { $in: orderIds } },
        { parentOrderId: 1, fulfilmentStatus: 1 },
      )
        .sort({ createdAt: 1 })
        .lean();

      for (const unit of units) {
        const key = unit.parentOrderId.toString();
        const existing = unitStatusesByOrderId.get(key) || [];
        existing.push(unit.fulfilmentStatus);
        unitStatusesByOrderId.set(key, existing);
      }
    }

    const items = orders.map((order) =>
      toListItemDto(
        order as unknown as IOrderDocument,
        unitStatusesByOrderId.get(order._id.toString()) || [],
      ),
    );

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return {
      items,
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    };
  }

  public async getOrderDetail(
    customerId: string,
    orderNumber: string,
  ): Promise<ICustomerOrderDetailDto> {
    if (!Types.ObjectId.isValid(customerId)) {
      throw new CustomerOrderError(
        'Authenticated customer identity is required',
        CUSTOMER_ORDER_ERROR_CODES.CUSTOMER_IDENTITY_REQUIRED,
        403,
      );
    }

    const normalizedOrderNumber = orderNumber.trim().toUpperCase();
    const order = await OrderModel.findOne({
      orderNumber: normalizedOrderNumber,
      customerId: new Types.ObjectId(customerId),
    }).lean();

    if (!order) {
      throw new CustomerOrderError(
        'Order not found',
        CUSTOMER_ORDER_ERROR_CODES.ORDER_NOT_FOUND,
        404,
      );
    }

    const fulfilmentUnits = await FulfilmentUnitModel.find({
      parentOrderId: order._id,
    })
      .sort({ createdAt: 1 })
      .lean();

    const partnerIds = Array.from(
      new Set(fulfilmentUnits.map((u) => u.partnerId.toString())),
    ).map((id) => new Types.ObjectId(id));

    const partnerMap = new Map<string, string>();
    if (partnerIds.length > 0) {
      const partners = await PartnerModel.find(
        { _id: { $in: partnerIds } },
        { _id: 1, businessName: 1, legalName: 1 },
      ).lean();

      for (const partner of partners) {
        partnerMap.set(
          partner._id.toString(),
          partner.businessName || partner.legalName || 'Assigned Partner',
        );
      }
    }

    const unitDtos = fulfilmentUnits.map((unit) =>
      toFulfilmentUnitDto(unit as unknown as IFulfilmentUnitDocument, partnerMap),
    );

    const listItem = toListItemDto(
      order as unknown as IOrderDocument,
      unitDtos.map((u) => u.fulfilmentStatus),
    );

    const addr = order.deliveryAddressSnapshot;

    return {
      ...listItem,
      customerSegment: order.customerSegment,
      deliveryAddress: {
        label: addr.label,
        recipientName: addr.recipientName,
        phone: addr.phone,
        streetAddress: addr.streetAddress,
        ...(addr.landmark ? { landmark: addr.landmark } : {}),
        city: addr.city,
        state: addr.state,
        pincode: addr.pincode,
        ...(addr.siteContactPerson ? { siteContactPerson: addr.siteContactPerson } : {}),
        ...(addr.heavyVehicleAccessInstructions
          ? { heavyVehicleAccessInstructions: addr.heavyVehicleAccessInstructions }
          : {}),
      },
      serviceArea: {
        name: order.serviceAreaSnapshot.name,
        city: order.serviceAreaSnapshot.city,
        state: order.serviceAreaSnapshot.state,
      },
      items: (order.items || []).map(toSafeLineItem),
      fulfilmentUnits: unitDtos,
      statusHistory: (order.statusHistory || []).map((entry) => ({
        status: entry.status,
        timestamp: toIsoString(entry.timestamp),
        ...(entry.reason ? { reason: entry.reason } : {}),
      })),
      ...(order.paymentDetails
        ? {
            paymentSummary: {
              status: order.paymentDetails.status,
              amountPaise: order.paymentDetails.amountPaise,
              ...(order.paymentDetails.paidAt
                ? { paidAt: toIsoString(order.paymentDetails.paidAt) }
                : {}),
            },
          }
        : {}),
      ...(order.cancellationReason ? { cancellationReason: order.cancellationReason } : {}),
      ...(order.cancelledAt ? { cancelledAt: toIsoString(order.cancelledAt) } : {}),
    };
  }
}

export const customerOrderService = new CustomerOrderService();
