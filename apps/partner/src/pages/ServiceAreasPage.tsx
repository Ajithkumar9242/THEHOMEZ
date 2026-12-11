import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Grid,
  Input,
  Row,
  Select,
  Skeleton,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  FiCheckCircle,
  FiMapPin,
  FiRefreshCw,
  FiSearch,
  FiShield,
  FiXCircle,
} from 'react-icons/fi';
import type { IPartnerServiceAreaItem } from '@thehomez/shared-types';
import { useAuth } from '../providers/AuthProvider.tsx';
import { ApiError } from '../services/api-client.ts';
import { serviceAreasApi } from '../features/service-areas/api/service-areas-client.ts';

export function ServiceAreasPage() {
  const { user } = useAuth();
  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;

  const [areas, setAreas] = useState<IPartnerServiceAreaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  useEffect(() => {
    if (!user?.partnerId) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    void serviceAreasApi
      .listAssigned(user.partnerId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setAreas(Array.isArray(res) ? res : []);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load assigned service areas.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [user?.partnerId, reloadTick]);

  // Summary counts from complete returned dataset
  const summary = useMemo(() => {
    const total = areas.length;
    const active = areas.filter((a) => a.isActive).length;
    const inactive = total - active;
    const totalPincodes = areas.reduce((sum, a) => sum + (a.pincodesCount || 0), 0);
    return { total, active, inactive, totalPincodes };
  }, [areas]);

  const filteredAreas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return areas.filter((area) => {
      if (statusFilter === 'active' && !area.isActive) return false;
      if (statusFilter === 'inactive' && area.isActive) return false;
      if (!q) return true;
      return (
        area.name.toLowerCase().includes(q) ||
        area.code.toLowerCase().includes(q) ||
        area.city.toLowerCase().includes(q) ||
        area.state.toLowerCase().includes(q)
      );
    });
  }, [areas, searchQuery, statusFilter]);

  const hasFilters = searchQuery.trim().length > 0 || statusFilter !== 'all';

  const handleClearFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
  };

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
      title: 'City & State',
      key: 'location',
      render: (_, record) => (
        <span>
          {record.city}, {record.state}
        </span>
      ),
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
            Service Areas
          </Typography.Title>
          <Typography.Text type="secondary">
            Read-only overview of delivery zones assigned to your partner account.
          </Typography.Text>
        </div>

        <Button
          icon={<FiRefreshCw size={14} aria-hidden="true" />}
          onClick={() => setReloadTick((t) => t + 1)}
          aria-label="Refresh service areas"
        >
          Refresh
        </Button>
      </div>

      <Alert
        type="info"
        showIcon
        icon={<FiShield size={16} aria-hidden="true" />}
        message="Admin-managed service area assignments"
        description="Service-area assignments and PIN code coverage are provisioned by TheHomez Operations. Partners cannot create, edit, remove, or self-assign service areas."
      />

      {/* Summary Counts */}
      <Row gutter={[16, 16]}>
        <Col xs={12} sm={6}>
          <Card className="partner-card" styles={{ body: { padding: 18 } }}>
            <Statistic
              title={
                <Space size={6}>
                  <FiMapPin size={14} aria-hidden="true" />
                  <span>Assigned Areas</span>
                </Space>
              }
              value={loading ? '--' : summary.total}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card className="partner-card" styles={{ body: { padding: 18 } }}>
            <Statistic
              title={
                <Space size={6}>
                  <FiCheckCircle size={14} color="#16a34a" aria-hidden="true" />
                  <span>Active Areas</span>
                </Space>
              }
              value={loading ? '--' : summary.active}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card className="partner-card" styles={{ body: { padding: 18 } }}>
            <Statistic
              title={
                <Space size={6}>
                  <FiXCircle size={14} color="#dc2626" aria-hidden="true" />
                  <span>Inactive Areas</span>
                </Space>
              }
              value={loading ? '--' : summary.inactive}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card className="partner-card" styles={{ body: { padding: 18 } }}>
            <Statistic
              title="Covered PIN Codes"
              value={loading ? '--' : summary.totalPincodes}
            />
          </Card>
        </Col>
      </Row>

      {/* Filters */}
      <Card className="partner-card" styles={{ body: { padding: 16 } }}>
        <Row gutter={[12, 12]} align="middle">
          <Col xs={24} md={12}>
            <Input
              allowClear
              placeholder="Search by area name, code, city, or state"
              prefix={<FiSearch size={14} style={{ opacity: 0.5 }} aria-hidden="true" />}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </Col>
          <Col xs={24} sm={12} md={6}>
            <Select
              style={{ width: '100%' }}
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: 'All Statuses' },
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Inactive' },
              ]}
            />
          </Col>
          {hasFilters ? (
            <Col xs={24} sm={12} md={6}>
              <Button type="link" onClick={handleClearFilters} style={{ paddingInline: 0 }}>
                Clear filters
              </Button>
            </Col>
          ) : null}
        </Row>
      </Card>

      {/* Error State */}
      {error ? (
        <Alert
          type="error"
          showIcon
          message="Unable to load service areas"
          description={error}
          action={
            <Button size="small" onClick={() => setReloadTick((t) => t + 1)}>
              Retry
            </Button>
          }
        />
      ) : null}

      {/* Table / Responsive Mobile Cards */}
      <Card className="partner-card" styles={{ body: { padding: isMobile ? 12 : 0 } }}>
        {loading ? (
          <div style={{ padding: 24 }}>
            <Skeleton active paragraph={{ rows: 4 }} />
          </div>
        ) : filteredAreas.length === 0 ? (
          <div style={{ padding: '40px 16px' }}>
            <Empty
              description={
                hasFilters
                  ? 'No assigned service areas match your current filter.'
                  : 'No service areas are currently assigned to your partner account.'
              }
            >
              {hasFilters ? <Button onClick={handleClearFilters}>Clear Filters</Button> : null}
            </Empty>
          </div>
        ) : isMobile ? (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            {filteredAreas.map((area) => (
              <Card key={area.id} size="small" style={{ borderRadius: 10 }}>
                <Space direction="vertical" size={6} style={{ width: '100%' }}>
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
                        <Typography.Text code style={{ fontSize: 12 }}>
                          {area.code}
                        </Typography.Text>
                      </div>
                    </div>
                    <Tag color={area.isActive ? 'green' : 'default'} style={{ marginInlineEnd: 0 }}>
                      {area.isActive ? 'Active' : 'Inactive'}
                    </Tag>
                  </div>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {area.city}, {area.state} &middot; {area.pincodesCount} PIN code(s)
                  </Typography.Text>
                </Space>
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
      </Card>
    </Space>
  );
}
