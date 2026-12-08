import { Types } from 'mongoose';
import {
  FulfilmentStatus,
  ParentOrderStatus,
  PermissionCode,
  PRODUCT_SCHEDULING_TIME_ZONE,
  UserType,
  type IDeferredReportMetric,
  type IKpiMetric,
  type IPartnerPerformanceRow,
  type IProductPerformanceRow,
  type IReportBreakdownRow,
  type IReportOverviewDto,
} from '@thehomez/shared-types';
import { OrderModel } from '../../models/order.model.js';
import { FulfilmentUnitModel } from '../../models/fulfilment-unit.model.js';
import { PartnerModel } from '../../models/partner.model.js';
import { ProductModel } from '../../models/product.model.js';
import { UserModel } from '../../models/user.model.js';
import { AdminDashboardService, type StaffSecurityContext } from '../admin-dashboard/admin-dashboard.service.js';
import type { AdminReportsQueryInput } from '../../routes/admin-reports.schemas.js';

const DEFERRED_REPORT_METRICS: IDeferredReportMetric[] = [
  {
    key: 'refunds',
    label: 'Refunds & Return Volume',
    decisionId: 8,
    reason: 'Pending Business Decision #8 (Return & Refund Policy); no RefundRequest model exists.',
  },
  {
    key: 'gst_tax_reports',
    label: 'GSTR-1 / GSTR-8 Tax Reports',
    decisionId: 9,
    reason: 'Pending Business Decision #9 (Tax / GST Treatment & Invoicing Model).',
  },
  {
    key: 'commission_yield',
    label: 'Marketplace Commission Yield',
    decisionId: 10,
    reason: 'Pending Business Decision #10 (Commission & Partner Ledger Rules).',
  },
  {
    key: 'outstanding_receivables',
    label: 'Outstanding B2B Receivables',
    decisionId: 11,
    reason: 'Pending Business Decision #11 (B2B Pay-Later & Credit Limits).',
  },
  {
    key: 'partner_settlements',
    label: 'Partner Settlement & Payout Totals',
    decisionId: 14,
    reason: 'Pending Business Decision #14 (Payout Cadence, Holds & Payout Provider).',
  },
];

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatIst(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone: PRODUCT_SCHEDULING_TIME_ZONE,
  }).format(new Date(iso));
}

export class AdminReportsService {
  private readonly dashboardService = new AdminDashboardService();

  private metric<T>(
    value: T,
    label: string,
    opts: Partial<IKpiMetric<T>> = {},
  ): IKpiMetric<T> {
    return {
      value,
      label,
      isAvailable: opts.isAvailable ?? true,
      status: opts.status ?? 'active',
      definitionNote: opts.definitionNote ?? 'Direct aggregation from authoritative MongoDB records.',
      grossOrNet: opts.grossOrNet ?? 'NOT_APPLICABLE',
      taxTreatment: opts.taxTreatment ?? 'NOT_APPLICABLE',
      deliveryFeeTreatment: opts.deliveryFeeTreatment ?? 'NOT_APPLICABLE',
      timestampBasis: opts.timestampBasis ?? 'CREATED_AT',
      sourceOfTruth: opts.sourceOfTruth ?? 'MongoDB',
      previousPeriodValue: opts.previousPeriodValue ?? null,
      changePercentage: opts.changePercentage ?? null,
    };
  }

  public async getOverview(
    query: AdminReportsQueryInput,
    staff: StaffSecurityContext,
  ): Promise<IReportOverviewDto> {
    const { startDate, endDate } = this.dashboardService.resolveDateBounds({
      dateRange: query.dateRange ?? '30d',
      startDate: query.startDate,
      endDate: query.endDate,
    });

    const canOrder = staff.isSuperAdmin || staff.permissions.includes(PermissionCode.ORDER_READ);
    const canPartner = staff.isSuperAdmin || staff.permissions.includes(PermissionCode.PARTNER_READ);
    const canCatalog = staff.isSuperAdmin || staff.permissions.includes(PermissionCode.CATALOG_READ);
    const canCustomer = staff.isSuperAdmin || staff.permissions.includes(PermissionCode.CUSTOMER_READ);

    const orderMatch: Record<string, unknown> = {
      createdAt: { $gte: startDate, $lte: endDate },
    };
    if (query.serviceAreaId) orderMatch.serviceAreaId = new Types.ObjectId(query.serviceAreaId);
    if (query.customerSegment) orderMatch.customerSegment = query.customerSegment;

    let totalOrders: number | null = null;
    let completedOrders: number | null = null;
    let cancelledOrders: number | null = null;
    let grossSalesPaise: number | null = null;
    let materialSubtotalPaise: number | null = null;
    let ordersByStatus: IReportBreakdownRow[] = [];
    let ordersByPaymentStatus: IReportBreakdownRow[] = [];
    let ordersBySegment: IReportBreakdownRow[] = [];
    let geographyBreakdown: IReportBreakdownRow[] = [];
    let productPerformance: IProductPerformanceRow[] = [];

    if (canOrder) {
      const [summaryAgg, statusAgg, paymentAgg, segmentAgg, geoAgg, productAgg] = await Promise.all([
        OrderModel.aggregate([
          { $match: orderMatch },
          {
            $group: {
              _id: null,
              totalOrders: { $sum: 1 },
              completedOrders: {
                $sum: { $cond: [{ $eq: ['$orderStatus', ParentOrderStatus.FULFILLED] }, 1, 0] },
              },
              cancelledOrders: {
                $sum: { $cond: [{ $eq: ['$orderStatus', ParentOrderStatus.CANCELLED] }, 1, 0] },
              },
              grossSalesPaise: {
                $sum: {
                  $cond: [
                    { $ne: ['$orderStatus', ParentOrderStatus.CANCELLED] },
                    '$grandTotalPaise',
                    0,
                  ],
                },
              },
              materialSubtotalPaise: {
                $sum: {
                  $cond: [
                    { $ne: ['$orderStatus', ParentOrderStatus.CANCELLED] },
                    '$materialSubtotalPaise',
                    0,
                  ],
                },
              },
            },
          },
        ]),
        OrderModel.aggregate([
          { $match: orderMatch },
          {
            $group: {
              _id: '$orderStatus',
              count: { $sum: 1 },
              amountPaise: { $sum: '$grandTotalPaise' },
            },
          },
          { $sort: { count: -1 } },
        ]),
        OrderModel.aggregate([
          { $match: orderMatch },
          {
            $group: {
              _id: '$paymentStatus',
              count: { $sum: 1 },
              amountPaise: { $sum: '$grandTotalPaise' },
            },
          },
          { $sort: { count: -1 } },
        ]),
        OrderModel.aggregate([
          { $match: orderMatch },
          {
            $group: {
              _id: '$customerSegment',
              count: { $sum: 1 },
              amountPaise: { $sum: '$grandTotalPaise' },
            },
          },
          { $sort: { count: -1 } },
        ]),
        OrderModel.aggregate([
          { $match: orderMatch },
          {
            $group: {
              _id: '$serviceAreaId',
              label: { $first: '$serviceAreaSnapshot.name' },
              count: { $sum: 1 },
              amountPaise: { $sum: '$grandTotalPaise' },
            },
          },
          { $sort: { count: -1 } },
          { $limit: 20 },
        ]),
        OrderModel.aggregate([
          { $match: { ...orderMatch, orderStatus: { $ne: ParentOrderStatus.CANCELLED } } },
          { $unwind: '$items' },
          {
            $group: {
              _id: '$items.productId',
              title: { $first: '$items.title' },
              sku: { $first: '$items.sku' },
              orderCount: { $sum: 1 },
              lineSubtotalPaise: { $sum: '$items.lineSubtotalPaise' },
            },
          },
          { $sort: { lineSubtotalPaise: -1 } },
          { $limit: 20 },
        ]),
      ]);

      const s = summaryAgg[0];
      totalOrders = s ? s.totalOrders : 0;
      completedOrders = s ? s.completedOrders : 0;
      cancelledOrders = s ? s.cancelledOrders : 0;
      grossSalesPaise = s ? s.grossSalesPaise : 0;
      materialSubtotalPaise = s ? s.materialSubtotalPaise : 0;

      ordersByStatus = statusAgg.map((r) => ({
        key: String(r._id),
        label: String(r._id),
        count: r.count,
        amountPaise: r.amountPaise,
      }));
      ordersByPaymentStatus = paymentAgg.map((r) => ({
        key: String(r._id),
        label: String(r._id),
        count: r.count,
        amountPaise: r.amountPaise,
      }));
      ordersBySegment = segmentAgg.map((r) => ({
        key: String(r._id),
        label: String(r._id),
        count: r.count,
        amountPaise: r.amountPaise,
      }));
      geographyBreakdown = geoAgg.map((r) => ({
        key: String(r._id),
        label: String(r.label || r._id),
        count: r.count,
        amountPaise: r.amountPaise,
      }));
      productPerformance = productAgg.map((r) => ({
        productId: String(r._id),
        title: String(r.title || 'Unknown'),
        sku: String(r.sku || ''),
        orderCount: r.orderCount,
        lineSubtotalPaise: r.lineSubtotalPaise,
      }));
    }

    let activePartners: number | null = null;
    let avgFulfilmentHours: number | null = null;
    let partnerPerformance: IPartnerPerformanceRow[] = [];

    if (canPartner) {
      const unitMatch: Record<string, unknown> = {
        createdAt: { $gte: startDate, $lte: endDate },
      };
      if (query.partnerId) unitMatch.partnerId = new Types.ObjectId(query.partnerId);

      const [partnerCount, unitAgg, deliveredUnits] = await Promise.all([
        PartnerModel.countDocuments({ status: 'ACTIVE' }),
        FulfilmentUnitModel.aggregate([
          { $match: unitMatch },
          {
            $group: {
              _id: '$partnerId',
              totalUnits: { $sum: 1 },
              deliveredUnits: {
                $sum: { $cond: [{ $eq: ['$fulfilmentStatus', FulfilmentStatus.DELIVERED] }, 1, 0] },
              },
              cancelledUnits: {
                $sum: { $cond: [{ $eq: ['$fulfilmentStatus', FulfilmentStatus.CANCELLED] }, 1, 0] },
              },
              grossSubtotalPaise: { $sum: '$subtotalPaise' },
            },
          },
          { $sort: { totalUnits: -1 } },
          { $limit: 20 },
        ]),
        FulfilmentUnitModel.find({
          ...unitMatch,
          fulfilmentStatus: FulfilmentStatus.DELIVERED,
        })
          .select('createdAt statusHistory')
          .lean(),
      ]);

      activePartners = partnerCount;

      const partnerIds = unitAgg.map((u) => u._id).filter(Boolean);
      const partners = partnerIds.length
        ? await PartnerModel.find({ _id: { $in: partnerIds } })
            .select('_id businessName')
            .lean()
        : [];
      const nameMap = new Map(partners.map((p) => [p._id.toString(), p.businessName]));

      partnerPerformance = unitAgg.map((u) => ({
        partnerId: String(u._id),
        businessName: nameMap.get(String(u._id)) || String(u._id),
        totalUnits: u.totalUnits,
        deliveredUnits: u.deliveredUnits,
        cancelledUnits: u.cancelledUnits,
        grossSubtotalPaise: u.grossSubtotalPaise,
      }));

      // Compute average fulfilment time (hours) from delivered units; remain null if none delivered
      const durationsHours: number[] = [];
      for (const unit of deliveredUnits) {
        const deliveredEntry = unit.statusHistory?.find(
          (h) => h.status === FulfilmentStatus.DELIVERED && h.timestamp,
        );
        if (deliveredEntry && unit.createdAt) {
          const ms = new Date(deliveredEntry.timestamp).getTime() - new Date(unit.createdAt).getTime();
          if (ms >= 0) durationsHours.push(ms / (1000 * 60 * 60));
        }
      }
      if (durationsHours.length > 0) {
        const avg = durationsHours.reduce((sum, v) => sum + v, 0) / durationsHours.length;
        avgFulfilmentHours = Math.round(avg * 100) / 100;
      }
    }

    const publishedProducts = canCatalog
      ? await ProductModel.countDocuments({ status: 'ACTIVE', publishedAt: { $ne: null } })
      : null;

    const totalCustomers = canCustomer
      ? await UserModel.countDocuments({ userType: UserType.CUSTOMER })
      : null;

    return {
      generatedAt: new Date().toISOString(),
      timezone: PRODUCT_SCHEDULING_TIME_ZONE,
      appliedFilters: {
        dateRange: query.dateRange ?? '30d',
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        serviceAreaId: query.serviceAreaId ?? null,
        customerSegment: query.customerSegment ?? null,
        partnerId: query.partnerId ?? null,
      },
      kpis: {
        totalOrders: this.metric(totalOrders, 'Total Orders', {
          isAvailable: canOrder,
          sourceOfTruth: 'orders',
          definitionNote: 'Count of all parent orders created within the selected date window.',
        }),
        completedOrders: this.metric(completedOrders, 'Delivered Orders', {
          isAvailable: canOrder,
          sourceOfTruth: 'orders',
          definitionNote: 'Count of parent orders with orderStatus = FULFILLED.',
        }),
        cancelledOrders: this.metric(cancelledOrders, 'Cancelled Orders', {
          isAvailable: canOrder,
          sourceOfTruth: 'orders',
          definitionNote: 'Count of parent orders with orderStatus = CANCELLED.',
        }),
        grossSalesPaise: this.metric(grossSalesPaise, 'Gross Order Total', {
          isAvailable: canOrder,
          grossOrNet: 'GROSS',
          taxTreatment: 'GST_INCLUSIVE',
          deliveryFeeTreatment: 'INCLUDED',
          sourceOfTruth: 'orders.grandTotalPaise',
          definitionNote:
            'Sum of grandTotalPaise for non-cancelled orders created in the selected date window.',
        }),
        materialSubtotalPaise: this.metric(materialSubtotalPaise, 'Material Subtotal', {
          isAvailable: canOrder,
          grossOrNet: 'NET',
          taxTreatment: 'GST_EXCLUSIVE',
          deliveryFeeTreatment: 'EXCLUDED',
          sourceOfTruth: 'orders.materialSubtotalPaise',
          definitionNote:
            'Sum of materialSubtotalPaise (excluding tax and delivery fees) for non-cancelled orders.',
        }),
        avgFulfilmentHours: this.metric(avgFulfilmentHours, 'Avg Fulfilment Time (hrs)', {
          isAvailable: canPartner && avgFulfilmentHours !== null,
          status: canPartner ? 'active' : 'deferred',
          timestampBasis: 'COMPLETED_AT',
          sourceOfTruth: 'fulfilment_units',
          definitionNote:
            'Mean hours from fulfilment unit creation to DELIVERED transition. Unavailable when zero units are delivered in range.',
        }),
        activePartners: this.metric(activePartners, 'Active Partners', {
          isAvailable: canPartner,
          sourceOfTruth: 'partners',
          definitionNote: 'Current count of partners with status = ACTIVE.',
        }),
        publishedProducts: this.metric(publishedProducts, 'Published Products', {
          isAvailable: canCatalog,
          sourceOfTruth: 'products',
          definitionNote: 'Current count of ACTIVE published products.',
        }),
        totalCustomers: this.metric(totalCustomers, 'Registered Customers', {
          isAvailable: canCustomer,
          sourceOfTruth: 'users',
          definitionNote: 'Current count of CUSTOMER accounts.',
        }),
      },
      ordersByStatus,
      ordersByPaymentStatus,
      ordersBySegment,
      geographyBreakdown,
      productPerformance,
      partnerPerformance,
      deferredMetrics: DEFERRED_REPORT_METRICS,
    };
  }

  public async exportOverviewCsv(
    query: AdminReportsQueryInput,
    staff: StaffSecurityContext,
  ): Promise<string> {
    const data = await this.getOverview(query, staff);
    const lines: string[] = [
      [csvCell('Generated At (Asia/Kolkata)'), csvCell(formatIst(data.generatedAt))].join(','),
      [csvCell('Generated At (UTC)'), csvCell(data.generatedAt)].join(','),
      [csvCell('Timezone'), csvCell(data.timezone)].join(','),
      [
        csvCell('Applied Date Range'),
        csvCell(`${data.appliedFilters.dateRange} (${data.appliedFilters.startDate} to ${data.appliedFilters.endDate})`),
      ].join(','),
      [
        csvCell('Applied Filters'),
        csvCell(
          `serviceAreaId=${data.appliedFilters.serviceAreaId ?? 'ALL'}; customerSegment=${data.appliedFilters.customerSegment ?? 'ALL'}; partnerId=${data.appliedFilters.partnerId ?? 'ALL'}`,
        ),
      ].join(','),
      '',
      [csvCell('Section'), csvCell('Key'), csvCell('Label'), csvCell('Value'), csvCell('Status'), csvCell('Source Of Truth')].join(','),
    ];

    for (const [key, metric] of Object.entries(data.kpis)) {
      lines.push(
        [
          csvCell('KPI'),
          csvCell(key),
          csvCell(metric.label),
          csvCell(metric.isAvailable && metric.value !== null ? metric.value : 'UNAVAILABLE'),
          csvCell(metric.isAvailable ? metric.status : 'UNAVAILABLE'),
          csvCell(metric.sourceOfTruth),
        ].join(','),
      );
    }

    for (const row of data.ordersByStatus) {
      lines.push(
        [csvCell('ORDER_STATUS'), csvCell(row.key), csvCell(row.label), csvCell(row.count), csvCell('ACTIVE'), csvCell('orders')].join(','),
      );
    }

    for (const row of data.ordersByPaymentStatus) {
      lines.push(
        [csvCell('PAYMENT_STATUS'), csvCell(row.key), csvCell(row.label), csvCell(row.count), csvCell('ACTIVE'), csvCell('orders')].join(','),
      );
    }

    for (const row of data.ordersBySegment) {
      lines.push(
        [csvCell('CUSTOMER_SEGMENT'), csvCell(row.key), csvCell(row.label), csvCell(row.count), csvCell('ACTIVE'), csvCell('orders')].join(','),
      );
    }

    for (const row of data.productPerformance) {
      lines.push(
        [csvCell('PRODUCT_PERFORMANCE'), csvCell(row.sku), csvCell(row.title), csvCell(row.lineSubtotalPaise), csvCell('ACTIVE'), csvCell('orders.items')].join(','),
      );
    }

    for (const row of data.partnerPerformance) {
      lines.push(
        [csvCell('PARTNER_PERFORMANCE'), csvCell(row.partnerId), csvCell(row.businessName), csvCell(row.totalUnits), csvCell('ACTIVE'), csvCell('fulfilment_units')].join(','),
      );
    }

    return lines.join('\n');
  }
}

export const adminReportsService = new AdminReportsService();
