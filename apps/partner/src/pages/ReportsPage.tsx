import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Grid,
  Input,
  Progress,
  Row,
  Skeleton,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  FiBarChart2,
  FiBox,
  FiCheckCircle,
  FiMapPin,
  FiRefreshCw,
  FiSearch,
  FiXCircle,
} from 'react-icons/fi';
import type { IPartnerServiceAreaItem } from '@thehomez/shared-types';
import { useAuth } from '../providers/AuthProvider.tsx';
import { ApiError } from '../services/api-client.ts';
import {
  availabilityApi,
  type IAvailabilityCounts,
} from '../features/availability/api/availability-client.ts';
import { serviceAreasApi } from '../features/service-areas/api/service-areas-client.ts';

export function ReportsPage() {
  const { user } = useAuth();
  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [availabilityCounts, setAvailabilityCounts] = useState<IAvailabilityCounts | null>(null);
  const [serviceAreas, setServiceAreas] = useState<IPartnerServiceAreaItem[]>([]);
  const [areaSearch, setAreaSearch] = useState('');

  useEffect(() => {
    const partnerId = user?.partnerId;
    if (!partnerId) return;

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    void Promise.allSettled([
      availabilityApi.getCounts(controller.signal),
      serviceAreasApi.listAssigned(partnerId, controller.signal),
    ]).then(([availRes, areasRes]) => {
      if (controller.signal.aborted) return;

      const errors: string[] = [];

      if (availRes.status === 'fulfilled') {
        setAvailabilityCounts(availRes.value);
      } else {
        setAvailabilityCounts(null);
        if (!(availRes.reason instanceof DOMException && availRes.reason.name === 'AbortError')) {
          errors.push(
            availRes.reason instanceof ApiError
              ? availRes.reason.message
              : 'Product availability metrics unavailable.',
          );
        }
      }

      if (areasRes.status === 'fulfilled') {
        setServiceAreas(Array.isArray(areasRes.value) ? areasRes.value : []);
      } else {
        setServiceAreas([]);
        if (!(areasRes.reason instanceof DOMException && areasRes.reason.name === 'AbortError')) {
          errors.push(
            areasRes.reason instanceof ApiError
              ? areasRes.reason.message
              : 'Service area coverage metrics unavailable.',
          );
        }
      }

      setError(errors.length > 0 ? errors.join(' ') : null);
      setLoading(false);
    });

    return () => controller.abort();
  }, [user?.partnerId, reloadTick]);

  const inStockRate = useMemo(() => {
    if (!availabilityCounts || availabilityCounts.total === 0) return 0;
    return Math.round((availabilityCounts.available / availabilityCounts.total) * 100);
  }, [availabilityCounts]);

  const areaStats = useMemo(() => {
    const total = serviceAreas.length;
    const active = serviceAreas.filter((a) => a.isActive).length;
    const inactive = total - active;
    const totalPincodes = serviceAreas.reduce((sum, a) => sum + (a.pincodesCount || 0), 0);
    return { total, active, inactive, totalPincodes };
  }, [serviceAreas]);

  const filteredAreas = useMemo(() => {
    const q = areaSearch.trim().toLowerCase();
    if (!q) return serviceAreas;
    return serviceAreas.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.code.toLowerCase().includes(q) ||
        a.city.toLowerCase().includes(q) ||
        a.state.toLowerCase().includes(q),
    );
  }, [serviceAreas, areaSearch]);

  const columns: ColumnsType<IPartnerServiceAreaItem> = [
    {
      title: 'Service Area',
      key: 'name',
      render: (_, record) => (
        <Space direction="vertical" size={2}>
          <Typography.Text strong>{record.name}</Typography.Text>
          <Typography.Text code style={{ fontSize: 12 }}>
            {record.code}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: 'Location',
      key: 'location',
      render: (_, record) => `${record.city}, ${record.state}`,
    },
    {
      title: 'Covered PIN Codes',
      dataIndex: 'pincodesCount',
      key: 'pincodesCount',
      render: (count: number) => (
        <Tag color="blue" style={{ marginInlineEnd: 0 }}>
          {count} PIN code(s)
        </Tag>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'isActive',
      key: 'isActive',
      render: (isActive: boolean) => (
        <Tag color={isActive ? 'green' : 'default'} style={{ marginInlineEnd: 0 }}>
          {isActive ? 'Active' : 'Inactive'}
        </Tag>
      ),
    },
  ];

  return (
    <Space direction="vertical" size={20} style={{ width: '100%' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>
            Operational Reports
          </Typography.Title>
          <Typography.Text type="secondary">
            Live catalogue availability and assigned service-area coverage metrics for your
            partner account.
          </Typography.Text>
        </div>

        <Button
          icon={<FiRefreshCw size={14} aria-hidden="true" />}
          onClick={() => setReloadTick((t) => t + 1)}
          aria-label="Refresh reports"
        >
          Refresh
        </Button>
      </div>

      <Alert
        type="info"
        showIcon
        icon={<FiBarChart2 size={16} aria-hidden="true" />}
        message="Order, sales, commission & settlement reports are pending"
        description="Order volume, revenue, commission, and payout reports are unavailable until Phase 2.3 (Orders & Fulfilment) and Finance Decisions #12 and #14 are approved. Date-range filtering is not supported on current Partner APIs."
      />

      {error ? (
        <Alert
          type="error"
          showIcon
          message="Some report metrics could not be loaded"
          description={error}
          action={
            <Button size="small" onClick={() => setReloadTick((t) => t + 1)}>
              Retry
            </Button>
          }
        />
      ) : null}

      {/* 1. Product Availability Summary */}
      <Card
        className="partner-card"
        title={
          <Space size={8}>
            <FiBox size={16} aria-hidden="true" />
            <span>Product Availability Summary</span>
          </Space>
        }
      >
        {loading ? (
          <Skeleton active paragraph={{ rows: 3 }} />
        ) : !availabilityCounts ? (
          <Empty description="Availability summary unavailable." />
        ) : (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Row gutter={[16, 16]}>
              <Col xs={24} sm={8}>
                <Statistic
                  title="Total Linked SKUs (all assigned areas)"
                  value={availabilityCounts.total}
                />
              </Col>
              <Col xs={12} sm={8}>
                <Statistic
                  title={
                    <Space size={6}>
                      <FiCheckCircle size={14} color="#16a34a" aria-hidden="true" />
                      <span>In-Stock SKUs</span>
                    </Space>
                  }
                  value={availabilityCounts.available}
                />
              </Col>
              <Col xs={12} sm={8}>
                <Statistic
                  title={
                    <Space size={6}>
                      <FiXCircle size={14} color="#dc2626" aria-hidden="true" />
                      <span>Out-of-Stock SKUs</span>
                    </Space>
                  }
                  value={availabilityCounts.unavailable}
                />
              </Col>
            </Row>

            <div>
              <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 4 }}>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  In-Stock Ratio (In-Stock SKUs / Total Linked SKUs)
                </Typography.Text>
                <Typography.Text strong style={{ fontSize: 12 }}>
                  {inStockRate}%
                </Typography.Text>
              </Space>
              <Progress percent={inStockRate} showInfo={false} strokeColor="#16a34a" />
            </div>
          </Space>
        )}
      </Card>

      {/* 2. Assigned Service-Area Coverage Report */}
      <Card
        className="partner-card"
        title={
          <Space size={8}>
            <FiMapPin size={16} aria-hidden="true" />
            <span>Service-Area Coverage Summary</span>
          </Space>
        }
        extra={
          <Input
            allowClear
            placeholder="Filter areas..."
            prefix={<FiSearch size={13} style={{ opacity: 0.5 }} aria-hidden="true" />}
            value={areaSearch}
            onChange={(e) => setAreaSearch(e.target.value)}
            style={{ width: isMobile ? 150 : 220 }}
          />
        }
      >
        {loading ? (
          <Skeleton active paragraph={{ rows: 4 }} />
        ) : (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Row gutter={[16, 16]}>
              <Col xs={12} sm={6}>
                <Statistic title="Assigned Areas" value={areaStats.total} />
              </Col>
              <Col xs={12} sm={6}>
                <Statistic title="Active Areas" value={areaStats.active} />
              </Col>
              <Col xs={12} sm={6}>
                <Statistic title="Inactive Areas" value={areaStats.inactive} />
              </Col>
              <Col xs={12} sm={6}>
                <Statistic title="Covered PIN Codes" value={areaStats.totalPincodes} />
              </Col>
            </Row>

            {filteredAreas.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  areaSearch.trim()
                    ? 'No assigned service areas match your filter.'
                    : 'No service areas assigned to this partner account.'
                }
              />
            ) : isMobile ? (
              <Space direction="vertical" size={10} style={{ width: '100%' }}>
                {filteredAreas.map((area) => (
                  <Card key={area.id} size="small" style={{ borderRadius: 10 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 8,
                      }}
                    >
                      <div>
                        <Typography.Text strong>{area.name}</Typography.Text>
                        <div>
                          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                            {area.code} &middot; {area.city}, {area.state} &middot;{' '}
                            {area.pincodesCount} PIN code(s)
                          </Typography.Text>
                        </div>
                      </div>
                      <Tag color={area.isActive ? 'green' : 'default'} style={{ marginInlineEnd: 0 }}>
                        {area.isActive ? 'Active' : 'Inactive'}
                      </Tag>
                    </div>
                  </Card>
                ))}
              </Space>
            ) : (
              <Table<IPartnerServiceAreaItem>
                rowKey="id"
                columns={columns}
                dataSource={filteredAreas}
                scroll={{ x: 'max-content' }}
                pagination={false}
              />
            )}
          </Space>
        )}
      </Card>
    </Space>
  );
}
