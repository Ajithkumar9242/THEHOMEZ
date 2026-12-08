import React from 'react';
import { Row, Col, Alert } from 'antd';
import {
  ShoppingOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  DollarOutlined,
  CreditCardOutlined,
  ShopOutlined,
  RiseOutlined,
  BankOutlined,
  TeamOutlined,
  AuditOutlined,
  AppstoreOutlined,
  EnvironmentOutlined,
} from '@ant-design/icons';
import type { IAdminDashboardSummaryDto } from '@thehomez/shared-types';
import { KpiCard } from './KpiCard.js';

interface KpiGridProps {
  summary: IAdminDashboardSummaryDto | null;
  loading: boolean;
  error: string | null;
}

export const KpiGrid: React.FC<KpiGridProps> = ({ summary, loading, error }) => {
  if (error) {
    return (
      <div style={{ marginBottom: 24 }}>
        <Alert type="error" showIcon message="Failed to load summary KPIs" description={error} />
      </div>
    );
  }

  return (
    <div className="kpi-grid-container" style={{ marginBottom: 24 }}>
      <Row gutter={[16, 16]}>
        {/* 1. Total Orders */}
        <Col xs={24} sm={12} md={8} lg={6}>
          <KpiCard
            metric={summary?.orders.totalOrders}
            loading={loading}
            icon={<ShoppingOutlined />}
            to="/orders"
          />
        </Col>

        {/* 2. Orders Awaiting Action */}
        <Col xs={24} sm={12} md={8} lg={6}>
          <KpiCard
            metric={summary?.orders.pendingActionOrders}
            loading={loading}
            icon={<ClockCircleOutlined />}
            to="/orders"
          />
        </Col>

        {/* 3. Completed Orders */}
        <Col xs={24} sm={12} md={8} lg={6}>
          <KpiCard
            metric={summary?.orders.completedOrders}
            loading={loading}
            icon={<CheckCircleOutlined />}
            to="/orders"
          />
        </Col>

        {/* 4. Fulfilment Rate */}
        <Col xs={24} sm={12} md={8} lg={6}>
          <KpiCard
            metric={summary?.fulfilment.fulfilmentRate}
            loading={loading}
            icon={<RiseOutlined />}
            suffix="%"
            to="/orders"
          />
        </Col>

        {/* 5. Active Partners */}
        <Col xs={24} sm={12} md={8} lg={6}>
          <KpiCard
            metric={summary?.fulfilment.activePartners}
            loading={loading}
            icon={<ShopOutlined />}
            to="/partners"
          />
        </Col>

        {/* 6. Registered Customers */}
        <Col xs={24} sm={12} md={8} lg={6}>
          <KpiCard
            metric={summary?.customers.totalCustomers}
            loading={loading}
            icon={<TeamOutlined />}
            to="/customers"
          />
        </Col>

        {/* 7. Pending B2B Verifications */}
        <Col xs={24} sm={12} md={8} lg={6}>
          <KpiCard
            metric={summary?.customers.pendingB2bVerifications}
            loading={loading}
            icon={<AuditOutlined />}
            to="/customers"
          />
        </Col>

        {/* 8. Catalog Master Products */}
        <Col xs={24} sm={12} md={8} lg={6}>
          <KpiCard
            metric={summary?.catalog.totalProducts}
            loading={loading}
            icon={<AppstoreOutlined />}
            to="/catalogue/categories"
          />
        </Col>

        {/* 9. Active Service Areas */}
        <Col xs={24} sm={12} md={8} lg={6}>
          <KpiCard
            metric={summary?.catalog.activeServiceAreas}
            loading={loading}
            icon={<EnvironmentOutlined />}
            to="/service-areas"
          />
        </Col>

        {/* 10. Gross Sales / GOV (Phase 4 pending definition) */}
        <Col xs={24} sm={12} md={8} lg={6}>
          <KpiCard
            metric={summary?.sales.grossSalesPaise}
            loading={loading}
            icon={<DollarOutlined />}
            formatAsCurrency
          />
        </Col>

        {/* 11. Successful Payments (Phase 4 deferred) */}
        <Col xs={24} sm={12} md={8} lg={6}>
          <KpiCard
            metric={summary?.payments.successfulPayments}
            loading={loading}
            icon={<CreditCardOutlined />}
          />
        </Col>

        {/* 12. Outstanding Settlements (Phase 4 deferred) */}
        <Col xs={24} sm={12} md={8} lg={6}>
          <KpiCard
            metric={summary?.settlements.outstandingSettlementPaise}
            loading={loading}
            icon={<BankOutlined />}
            formatAsCurrency
          />
        </Col>
      </Row>
    </div>
  );
};
