import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Input,
  Result,
  Row,
  Select,
  Skeleton,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  BarChartOutlined,
  DownloadOutlined,
  InfoCircleOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  PermissionCode,
  type DashboardDateRange,
  type IKpiMetric,
  type IPartnerPerformanceRow,
  type IProductPerformanceRow,
  type IReportBreakdownRow,
  type IReportFilterDto,
  type IReportOverviewDto,
} from '@thehomez/shared-types';
import { useAuth } from '../../../providers/AuthProvider.js';
import { ApiError } from '../../../services/api-client.js';
import { reportsClient } from '../api/reports-client.js';

const { Paragraph, Text, Title } = Typography;

function formatInrFromPaise(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

function KpiCard({
  metric,
  isCurrency = false,
}: {
  metric: IKpiMetric<number | null>;
  isCurrency?: boolean;
}) {
  const available = metric.isAvailable && metric.value !== null;
  const displayValue = available
    ? isCurrency
      ? formatInrFromPaise(metric.value as number)
      : String(metric.value)
    : 'Unavailable';

  return (
    <Card size="small">
      <Space direction="vertical" size={4} style={{ width: '100%' }}>
        <Space style={{ width: '100%', justifyContent: 'space-between' }}>
          <Text type="secondary">{metric.label}</Text>
          <Tooltip title={`${metric.definitionNote} (Source: ${metric.sourceOfTruth})`}>
            <InfoCircleOutlined />
          </Tooltip>
        </Space>
        <Statistic value={displayValue} />
        <Space size={4}>
          <Tag color={available ? 'blue' : 'default'}>
            {available ? metric.sourceOfTruth : 'Unavailable'}
          </Tag>
          {metric.grossOrNet !== 'NOT_APPLICABLE' && <Tag>{metric.grossOrNet}</Tag>}
        </Space>
      </Space>
    </Card>
  );
}

export function ReportsPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.roles?.includes('SUPER_ADMIN') ?? false;
  const canAccessReports =
    isSuperAdmin ||
    user?.permissions.includes(PermissionCode.AUDIT_READ) === true ||
    user?.permissions.includes(PermissionCode.ORDER_READ) === true ||
    user?.permissions.includes(PermissionCode.PARTNER_READ) === true ||
    user?.permissions.includes(PermissionCode.FINANCE_READ) === true;

  const [dateRangeDraft, setDateRangeDraft] = useState<DashboardDateRange>('30d');
  const [startDateDraft, setStartDateDraft] = useState('');
  const [endDateDraft, setEndDateDraft] = useState('');
  const [segmentDraft, setSegmentDraft] = useState<'B2B' | 'B2C' | undefined>();

  const [appliedFilters, setAppliedFilters] = useState<IReportFilterDto>({ dateRange: '30d' });
  const [overview, setOverview] = useState<IReportOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!canAccessReports) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    reportsClient
      .getOverview(appliedFilters, { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) setOverview(res);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [canAccessReports, appliedFilters]);

  if (!canAccessReports) {
    return (
      <Result
        status="403"
        title="Permission required"
        subTitle="You do not have permission to access Reports & Analytics."
      />
    );
  }

  const applyFilters = () => {
    setAppliedFilters({
      dateRange: dateRangeDraft,
      startDate:
        dateRangeDraft === 'custom' && startDateDraft
          ? new Date(`${startDateDraft}T00:00:00+05:30`).toISOString()
          : undefined,
      endDate:
        dateRangeDraft === 'custom' && endDateDraft
          ? new Date(`${endDateDraft}T23:59:59+05:30`).toISOString()
          : undefined,
      customerSegment: segmentDraft,
    });
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const csv = await reportsClient.downloadCsv(appliedFilters);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `thehomez-report-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      message.success('Report exported with generation metadata and Asia/Kolkata timezone');
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Failed to export CSV');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card>
        <Row justify="space-between" align="middle" gutter={[16, 16]}>
          <Col>
            <Space direction="vertical" size={4}>
              <Space align="center">
                <BarChartOutlined />
                <Title level={3} style={{ margin: 0 }}>
                  Reports & Analytics
                </Title>
              </Space>
              <Paragraph type="secondary" style={{ marginBottom: 0 }}>
                Role-scoped operational, commercial, product, segment, geography, and partner
                fulfilment analytics (`Asia/Kolkata` export metadata).
              </Paragraph>
            </Space>
          </Col>
          <Col>
            <Button
              type="primary"
              icon={<DownloadOutlined />}
              loading={exporting}
              onClick={handleExportCsv}
            >
              Export CSV
            </Button>
          </Col>
        </Row>
      </Card>

      <Card>
        <Row gutter={[12, 12]} align="middle">
          <Col xs={12} md={5}>
            <Select
              aria-label="Date range"
              style={{ width: '100%' }}
              value={dateRangeDraft}
              onChange={setDateRangeDraft}
              options={[
                { label: 'Today', value: 'today' },
                { label: 'Last 7 days', value: '7d' },
                { label: 'Last 30 days', value: '30d' },
                { label: 'Last 90 days', value: '90d' },
                { label: 'Custom range', value: 'custom' },
              ]}
            />
          </Col>
          {dateRangeDraft === 'custom' && (
            <>
              <Col xs={12} md={4}>
                <Input
                  aria-label="Start date"
                  type="date"
                  value={startDateDraft}
                  onChange={(e) => setStartDateDraft(e.target.value)}
                />
              </Col>
              <Col xs={12} md={4}>
                <Input
                  aria-label="End date"
                  type="date"
                  value={endDateDraft}
                  onChange={(e) => setEndDateDraft(e.target.value)}
                />
              </Col>
            </>
          )}
          <Col xs={12} md={5}>
            <Select
              aria-label="Customer segment"
              placeholder="All segments"
              allowClear
              style={{ width: '100%' }}
              value={segmentDraft}
              onChange={setSegmentDraft}
              options={[
                { label: 'B2B', value: 'B2B' },
                { label: 'B2C', value: 'B2C' },
              ]}
            />
          </Col>
          <Col xs={12} md={6}>
            <Button type="primary" icon={<SearchOutlined />} onClick={applyFilters}>
              Apply Filters
            </Button>
          </Col>
        </Row>
      </Card>

      {loading ? (
        <Card>
          <Skeleton active paragraph={{ rows: 6 }} />
        </Card>
      ) : error ? (
        <Alert
          type="error"
          showIcon
          message="Failed to load reports"
          description={error instanceof ApiError ? error.message : 'Unexpected request error'}
        />
      ) : overview ? (
        <>
          <Row gutter={[16, 16]}>
            <Col xs={24} sm={12} md={8}>
              <KpiCard metric={overview.kpis.totalOrders} />
            </Col>
            <Col xs={24} sm={12} md={8}>
              <KpiCard metric={overview.kpis.completedOrders} />
            </Col>
            <Col xs={24} sm={12} md={8}>
              <KpiCard metric={overview.kpis.cancelledOrders} />
            </Col>
            <Col xs={24} sm={12} md={8}>
              <KpiCard metric={overview.kpis.grossSalesPaise} isCurrency />
            </Col>
            <Col xs={24} sm={12} md={8}>
              <KpiCard metric={overview.kpis.materialSubtotalPaise} isCurrency />
            </Col>
            <Col xs={24} sm={12} md={8}>
              <KpiCard metric={overview.kpis.avgFulfilmentHours} />
            </Col>
            <Col xs={24} sm={12} md={8}>
              <KpiCard metric={overview.kpis.activePartners} />
            </Col>
            <Col xs={24} sm={12} md={8}>
              <KpiCard metric={overview.kpis.publishedProducts} />
            </Col>
            <Col xs={24} sm={12} md={8}>
              <KpiCard metric={overview.kpis.totalCustomers} />
            </Col>
          </Row>

          <Card>
            <Tabs
              items={[
                {
                  key: 'orders',
                  label: 'Orders & Segments',
                  children: (
                    <Row gutter={[16, 16]}>
                      <Col xs={24} md={8}>
                        <Title level={5}>By Order Status</Title>
                        <Table<IReportBreakdownRow>
                          rowKey="key"
                          size="small"
                          pagination={false}
                          locale={{ emptyText: <Empty description="No order records" /> }}
                          dataSource={overview.ordersByStatus}
                          columns={[
                            { title: 'Status', dataIndex: 'label', key: 'label' },
                            { title: 'Orders', dataIndex: 'count', key: 'count' },
                            {
                              title: 'Total',
                              dataIndex: 'amountPaise',
                              key: 'amountPaise',
                              render: (v: number | null) =>
                                v !== null ? formatInrFromPaise(v) : '—',
                            },
                          ]}
                        />
                      </Col>
                      <Col xs={24} md={8}>
                        <Title level={5}>By Payment Status</Title>
                        <Table<IReportBreakdownRow>
                          rowKey="key"
                          size="small"
                          pagination={false}
                          locale={{ emptyText: <Empty description="No payment records" /> }}
                          dataSource={overview.ordersByPaymentStatus}
                          columns={[
                            { title: 'Status', dataIndex: 'label', key: 'label' },
                            { title: 'Orders', dataIndex: 'count', key: 'count' },
                            {
                              title: 'Total',
                              dataIndex: 'amountPaise',
                              key: 'amountPaise',
                              render: (v: number | null) =>
                                v !== null ? formatInrFromPaise(v) : '—',
                            },
                          ]}
                        />
                      </Col>
                      <Col xs={24} md={8}>
                        <Title level={5}>By Customer Segment</Title>
                        <Table<IReportBreakdownRow>
                          rowKey="key"
                          size="small"
                          pagination={false}
                          locale={{ emptyText: <Empty description="No segment records" /> }}
                          dataSource={overview.ordersBySegment}
                          columns={[
                            { title: 'Segment', dataIndex: 'label', key: 'label' },
                            { title: 'Orders', dataIndex: 'count', key: 'count' },
                            {
                              title: 'Total',
                              dataIndex: 'amountPaise',
                              key: 'amountPaise',
                              render: (v: number | null) =>
                                v !== null ? formatInrFromPaise(v) : '—',
                            },
                          ]}
                        />
                      </Col>
                    </Row>
                  ),
                },
                {
                  key: 'products',
                  label: 'Products & Geography',
                  children: (
                    <Row gutter={[16, 16]}>
                      <Col xs={24} md={14}>
                        <Title level={5}>Top Products</Title>
                        <Table<IProductPerformanceRow>
                          rowKey="productId"
                          size="small"
                          pagination={false}
                          locale={{ emptyText: <Empty description="No product order lines" /> }}
                          dataSource={overview.productPerformance}
                          columns={[
                            { title: 'SKU', dataIndex: 'sku', key: 'sku' },
                            { title: 'Product', dataIndex: 'title', key: 'title' },
                            { title: 'Lines', dataIndex: 'orderCount', key: 'orderCount' },
                            {
                              title: 'Line Subtotal',
                              dataIndex: 'lineSubtotalPaise',
                              key: 'lineSubtotalPaise',
                              render: (v: number) => formatInrFromPaise(v),
                            },
                          ]}
                        />
                      </Col>
                      <Col xs={24} md={10}>
                        <Title level={5}>By Service Area</Title>
                        <Table<IReportBreakdownRow>
                          rowKey="key"
                          size="small"
                          pagination={false}
                          locale={{ emptyText: <Empty description="No geography data" /> }}
                          dataSource={overview.geographyBreakdown}
                          columns={[
                            { title: 'Service Area', dataIndex: 'label', key: 'label' },
                            { title: 'Orders', dataIndex: 'count', key: 'count' },
                            {
                              title: 'Total',
                              dataIndex: 'amountPaise',
                              key: 'amountPaise',
                              render: (v: number | null) =>
                                v !== null ? formatInrFromPaise(v) : '—',
                            },
                          ]}
                        />
                      </Col>
                    </Row>
                  ),
                },
                {
                  key: 'partners',
                  label: 'Partner Performance',
                  children: (
                    <Table<IPartnerPerformanceRow>
                      rowKey="partnerId"
                      size="small"
                      pagination={false}
                      locale={{ emptyText: <Empty description="No fulfilment units in range" /> }}
                      dataSource={overview.partnerPerformance}
                      columns={[
                        { title: 'Partner', dataIndex: 'businessName', key: 'businessName' },
                        { title: 'Total Units', dataIndex: 'totalUnits', key: 'totalUnits' },
                        { title: 'Delivered', dataIndex: 'deliveredUnits', key: 'deliveredUnits' },
                        { title: 'Cancelled', dataIndex: 'cancelledUnits', key: 'cancelledUnits' },
                        {
                          title: 'Gross Subtotal',
                          dataIndex: 'grossSubtotalPaise',
                          key: 'grossSubtotalPaise',
                          render: (v: number) => formatInrFromPaise(v),
                        },
                      ]}
                    />
                  ),
                },
                {
                  key: 'deferred',
                  label: 'Unavailable / Deferred Metrics',
                  children: (
                    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                      <Alert
                        type="info"
                        showIcon
                        message="Accounting & Policy Governance (FR-REP-005)"
                        description="Metrics blocked by unresolved Business Decisions are explicitly marked unavailable rather than fabricated or rendered as zero."
                      />
                      <Table
                        rowKey="key"
                        size="small"
                        pagination={false}
                        dataSource={overview.deferredMetrics}
                        columns={[
                          { title: 'Metric', dataIndex: 'label', key: 'label' },
                          {
                            title: 'Decision',
                            dataIndex: 'decisionId',
                            key: 'decisionId',
                            render: (id: number) => <Tag>Decision #{id}</Tag>,
                          },
                          { title: 'Reason', dataIndex: 'reason', key: 'reason' },
                        ]}
                      />
                    </Space>
                  ),
                },
              ]}
            />
          </Card>
        </>
      ) : null}
    </Space>
  );
}
