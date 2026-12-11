import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  List,
  Row,
  Skeleton,
  Space,
  Statistic,
  Tag,
  Typography,
} from 'antd';
import {
  FiArrowRight,
  FiBarChart2,
  FiBox,
  FiCheckCircle,
  FiClock,
  FiMapPin,
  FiPackage,
  FiRefreshCw,
  FiXCircle,
} from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';
import type { IPartnerProductDto, IPartnerServiceAreaItem } from '@thehomez/shared-types';
import { useAuth } from '../providers/AuthProvider.tsx';
import { ApiError } from '../services/api-client.ts';
import {
  availabilityApi,
  type IAvailabilityCounts,
} from '../features/availability/api/availability-client.ts';
import { serviceAreasApi } from '../features/service-areas/api/service-areas-client.ts';

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const [counts, setCounts] = useState<IAvailabilityCounts | null>(null);
  const [recentSkus, setRecentSkus] = useState<IPartnerProductDto[]>([]);
  const [serviceAreas, setServiceAreas] = useState<IPartnerServiceAreaItem[]>([]);

  useEffect(() => {
    if (!user?.partnerId) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    void Promise.allSettled([
      availabilityApi.getCounts(controller.signal),
      availabilityApi.list({ page: 1, limit: 5 }, controller.signal),
      serviceAreasApi.listAssigned(user.partnerId, controller.signal),
    ]).then(([countsRes, recentRes, areasRes]) => {
      if (controller.signal.aborted) return;

      const errors: string[] = [];

      if (countsRes.status === 'fulfilled') {
        setCounts(countsRes.value);
      } else {
        setCounts(null);
        if (!(countsRes.reason instanceof DOMException && countsRes.reason.name === 'AbortError')) {
          errors.push(
            countsRes.reason instanceof ApiError
              ? countsRes.reason.message
              : 'Availability summary unavailable.',
          );
        }
      }

      if (recentRes.status === 'fulfilled') {
        setRecentSkus(recentRes.value.data || []);
      } else {
        setRecentSkus([]);
        if (!(recentRes.reason instanceof DOMException && recentRes.reason.name === 'AbortError')) {
          errors.push(
            recentRes.reason instanceof ApiError
              ? recentRes.reason.message
              : 'Recent SKU links unavailable.',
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
              : 'Service area summary unavailable.',
          );
        }
      }

      setError(errors.length > 0 ? errors.join(' ') : null);
      setLoading(false);
    });

    return () => controller.abort();
  }, [user?.partnerId, retryCount]);

  const areaSummary = useMemo(() => {
    const total = serviceAreas.length;
    const active = serviceAreas.filter((a) => a.isActive).length;
    const pincodes = serviceAreas.reduce((sum, a) => sum + (a.pincodesCount || 0), 0);
    return { total, active, pincodes };
  }, [serviceAreas]);

  const placeholderKpis = [
    {
      title: 'Pending Orders',
      icon: <FiPackage size={16} aria-hidden="true" />,
      note: 'Placeholder — Partner Orders API pending approval (Phase 2.3)',
    },
    {
      title: 'Active Fulfilments',
      icon: <FiClock size={16} aria-hidden="true" />,
      note: 'Placeholder — Fulfilment API pending approval (Phase 2.3)',
    },
    {
      title: 'Settlements & Payouts',
      icon: <FiBarChart2 size={16} aria-hidden="true" />,
      note: 'Placeholder — Finance policy pending (Decisions #12, #14)',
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
            Partner Operations Dashboard
          </Typography.Title>
          <Typography.Text type="secondary">
            Signed in as {user?.name || user?.phone} &middot; Tenant ID{' '}
            <code>{user?.partnerId}</code>
          </Typography.Text>
        </div>

        <Space size={8}>
          <Tag color="green" style={{ marginInlineEnd: 0, fontWeight: 600 }}>
            ACTIVE PARTNER
          </Tag>
          <Button
            icon={<FiRefreshCw size={14} aria-hidden="true" />}
            onClick={() => setRetryCount((c) => c + 1)}
            aria-label="Refresh dashboard"
          >
            Refresh
          </Button>
        </Space>
      </div>

      {error ? (
        <Alert
          type="warning"
          showIcon
          message="Some live summary metrics could not be loaded"
          description={error}
          action={
            <Button size="small" onClick={() => setRetryCount((c) => c + 1)}>
              Retry
            </Button>
          }
        />
      ) : null}

      {/* Live Operational KPIs */}
      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} lg={6}>
          <Card className="partner-card" styles={{ body: { padding: 18 } }}>
            {loading ? (
              <Skeleton active paragraph={{ rows: 1 }} />
            ) : (
              <Space direction="vertical" size={6} style={{ width: '100%' }}>
                <Statistic
                  title={
                    <Space size={6}>
                      <FiBox size={15} aria-hidden="true" />
                      <span>Configured SKU Links</span>
                    </Space>
                  }
                  value={counts?.total ?? '--'}
                />
                <Tag color="blue" style={{ marginInlineEnd: 0 }}>
                  Live API
                </Tag>
              </Space>
            )}
          </Card>
        </Col>

        <Col xs={12} sm={12} lg={6}>
          <Card className="partner-card" styles={{ body: { padding: 18 } }}>
            {loading ? (
              <Skeleton active paragraph={{ rows: 1 }} />
            ) : (
              <Space direction="vertical" size={6} style={{ width: '100%' }}>
                <Statistic
                  title={
                    <Space size={6}>
                      <FiCheckCircle size={15} color="#16a34a" aria-hidden="true" />
                      <span>In-Stock SKUs</span>
                    </Space>
                  }
                  value={counts?.available ?? '--'}
                />
                <Tag color="green" style={{ marginInlineEnd: 0 }}>
                  Live API
                </Tag>
              </Space>
            )}
          </Card>
        </Col>

        <Col xs={12} sm={12} lg={6}>
          <Card className="partner-card" styles={{ body: { padding: 18 } }}>
            {loading ? (
              <Skeleton active paragraph={{ rows: 1 }} />
            ) : (
              <Space direction="vertical" size={6} style={{ width: '100%' }}>
                <Statistic
                  title={
                    <Space size={6}>
                      <FiXCircle size={15} color="#dc2626" aria-hidden="true" />
                      <span>Out-of-Stock SKUs</span>
                    </Space>
                  }
                  value={counts?.unavailable ?? '--'}
                />
                <Tag color="default" style={{ marginInlineEnd: 0 }}>
                  Live API
                </Tag>
              </Space>
            )}
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card className="partner-card" styles={{ body: { padding: 18 } }}>
            {loading ? (
              <Skeleton active paragraph={{ rows: 1 }} />
            ) : (
              <Space direction="vertical" size={6} style={{ width: '100%' }}>
                <Statistic
                  title={
                    <Space size={6}>
                      <FiMapPin size={15} aria-hidden="true" />
                      <span>Assigned Service Areas</span>
                    </Space>
                  }
                  value={areaSummary.total}
                  suffix={
                    <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                      ({areaSummary.active} active)
                    </Typography.Text>
                  }
                />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {areaSummary.pincodes} PIN code(s) covered
                </Typography.Text>
              </Space>
            )}
          </Card>
        </Col>
      </Row>

      {/* Live Operational Summaries */}
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card
            className="partner-card"
            title="Recent Availability Links"
            extra={
              <Button
                type="link"
                size="small"
                icon={<FiArrowRight size={13} aria-hidden="true" />}
                iconPosition="end"
                onClick={() => navigate('/availability')}
                style={{ paddingInline: 0 }}
              >
                Manage Availability
              </Button>
            }
          >
            {loading ? (
              <Skeleton active paragraph={{ rows: 4 }} />
            ) : recentSkus.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No product availability links configured yet."
              >
                <Button type="primary" size="small" onClick={() => navigate('/availability')}>
                  Go to Product Availability
                </Button>
              </Empty>
            ) : (
              <List
                size="small"
                dataSource={recentSkus}
                renderItem={(item) => (
                  <List.Item
                    extra={
                      <Space size={6}>
                        <Tag color={item.isAvailable ? 'green' : 'default'} style={{ marginInlineEnd: 0 }}>
                          {item.isAvailable ? 'In Stock' : 'Out of Stock'}
                        </Tag>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {item.minLeadTimeHours}h
                        </Typography.Text>
                      </Space>
                    }
                  >
                    <List.Item.Meta
                      title={
                        <span>
                          {item.product?.title || item.productId}
                          {item.variant ? ` (${item.variant.title})` : ''}
                        </span>
                      }
                      description={
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {item.serviceArea?.name || item.serviceAreaId} &middot; SKU{' '}
                          <code>{item.variant?.sku || item.product?.sku || '--'}</code>
                        </Typography.Text>
                      }
                    />
                  </List.Item>
                )}
              />
            )}
          </Card>
        </Col>

        <Col xs={24} lg={10}>
          <Card
            className="partner-card"
            title="Assigned Service Areas"
            extra={
              <Button
                type="link"
                size="small"
                icon={<FiArrowRight size={13} aria-hidden="true" />}
                iconPosition="end"
                onClick={() => navigate('/service-areas')}
                style={{ paddingInline: 0 }}
              >
                View All
              </Button>
            }
          >
            {loading ? (
              <Skeleton active paragraph={{ rows: 4 }} />
            ) : serviceAreas.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No service areas assigned to this partner account."
              />
            ) : (
              <List
                size="small"
                dataSource={serviceAreas.slice(0, 5)}
                renderItem={(area) => (
                  <List.Item
                    extra={
                      <Tag color={area.isActive ? 'green' : 'default'} style={{ marginInlineEnd: 0 }}>
                        {area.isActive ? 'Active' : 'Inactive'}
                      </Tag>
                    }
                  >
                    <List.Item.Meta
                      title={area.name}
                      description={
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {area.code} &middot; {area.city}, {area.state} &middot;{' '}
                          {area.pincodesCount} PIN code(s)
                        </Typography.Text>
                      }
                    />
                  </List.Item>
                )}
              />
            )}
          </Card>
        </Col>
      </Row>

      {/* Deferred / Placeholder KPIs */}
      <Row gutter={[16, 16]}>
        {placeholderKpis.map((kpi) => (
          <Col xs={24} sm={12} lg={8} key={kpi.title}>
            <Card className="partner-card" styles={{ body: { padding: 18 } }}>
              <Space direction="vertical" size={6} style={{ width: '100%' }}>
                <Statistic
                  title={
                    <Space size={6}>
                      {kpi.icon}
                      <span>{kpi.title}</span>
                    </Space>
                  }
                  value="--"
                />
                <Space size={6} wrap>
                  <Tag color="default" style={{ marginInlineEnd: 0 }}>
                    Placeholder
                  </Tag>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {kpi.note}
                  </Typography.Text>
                </Space>
              </Space>
            </Card>
          </Col>
        ))}
      </Row>
    </Space>
  );
}
