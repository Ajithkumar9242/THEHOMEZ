import type { DashboardDateRange, IKpiMetric } from './admin-dashboard.js';

export interface IReportFilterDto {
  dateRange?: DashboardDateRange;
  startDate?: string;
  endDate?: string;
  serviceAreaId?: string;
  customerSegment?: 'B2B' | 'B2C';
  partnerId?: string;
}

export interface IReportBreakdownRow {
  key: string;
  label: string;
  count: number;
  amountPaise: number | null;
}

export interface IProductPerformanceRow {
  productId: string;
  title: string;
  sku: string;
  orderCount: number;
  lineSubtotalPaise: number;
}

export interface IPartnerPerformanceRow {
  partnerId: string;
  businessName: string;
  totalUnits: number;
  deliveredUnits: number;
  cancelledUnits: number;
  grossSubtotalPaise: number;
}

export interface IDeferredReportMetric {
  key: string;
  label: string;
  decisionId: number;
  reason: string;
}

export interface IReportOverviewDto {
  generatedAt: string;
  timezone: 'Asia/Kolkata';
  appliedFilters: {
    dateRange: DashboardDateRange;
    startDate: string;
    endDate: string;
    serviceAreaId: string | null;
    customerSegment: 'B2B' | 'B2C' | null;
    partnerId: string | null;
  };
  kpis: {
    totalOrders: IKpiMetric<number | null>;
    completedOrders: IKpiMetric<number | null>;
    cancelledOrders: IKpiMetric<number | null>;
    grossSalesPaise: IKpiMetric<number | null>;
    materialSubtotalPaise: IKpiMetric<number | null>;
    avgFulfilmentHours: IKpiMetric<number | null>;
    activePartners: IKpiMetric<number | null>;
    publishedProducts: IKpiMetric<number | null>;
    totalCustomers: IKpiMetric<number | null>;
  };
  ordersByStatus: IReportBreakdownRow[];
  ordersByPaymentStatus: IReportBreakdownRow[];
  ordersBySegment: IReportBreakdownRow[];
  geographyBreakdown: IReportBreakdownRow[];
  productPerformance: IProductPerformanceRow[];
  partnerPerformance: IPartnerPerformanceRow[];
  deferredMetrics: IDeferredReportMetric[];
}
