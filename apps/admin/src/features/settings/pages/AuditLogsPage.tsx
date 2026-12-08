import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Empty,
  Input,
  Result,
  Row,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowLeftOutlined,
  AuditOutlined,
  ClearOutlined,
  EyeOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import {
  PermissionCode,
  type AuditActorType,
  type AuditEntityType,
  type AuditLogEntryDTO,
} from '@thehomez/shared-types';
import { useAuth } from '../../../providers/AuthProvider.js';
import { ApiError } from '../../../services/api-client.js';
import { settingsClient } from '../api/settings-client.js';

const { Paragraph, Text, Title } = Typography;

const ENTITY_TYPES: AuditEntityType[] = [
  'PARTNER',
  'PARTNER_APPLICATION',
  'CUSTOMER',
  'ORDER',
  'FULFILMENT_UNIT',
  'PRICING',
  'PARTNER_AVAILABILITY',
  'SERVICE_AREA',
  'SYSTEM_STORAGE',
  'PRODUCT',
];

const ACTOR_TYPES: AuditActorType[] = ['STAFF', 'PARTNER', 'CUSTOMER', 'SYSTEM'];

function formatUtcInIst(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

export function AuditLogsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const isSuperAdmin = user?.roles?.includes('SUPER_ADMIN') ?? false;
  const canReadAudit =
    isSuperAdmin || user?.permissions.includes(PermissionCode.AUDIT_READ) === true;

  // Draft filters
  const [searchDraft, setSearchDraft] = useState('');
  const [entityTypeDraft, setEntityTypeDraft] = useState<AuditEntityType | undefined>();
  const [actorTypeDraft, setActorTypeDraft] = useState<AuditActorType | undefined>();
  const [actionDraft, setActionDraft] = useState('');
  const [actorIdDraft, setActorIdDraft] = useState('');
  const [entityIdDraft, setEntityIdDraft] = useState('');
  const [startDateDraft, setStartDateDraft] = useState('');
  const [endDateDraft, setEndDateDraft] = useState('');

  // Applied filters
  const [filters, setFilters] = useState<{
    page: number;
    limit: number;
    search?: string;
    entityType?: AuditEntityType;
    actorType?: AuditActorType;
    action?: string;
    actorId?: string;
    entityId?: string;
    startDate?: string;
    endDate?: string;
  }>({ page: 1, limit: 25 });

  const [items, setItems] = useState<AuditLogEntryDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [selectedEntry, setSelectedEntry] = useState<AuditLogEntryDTO | null>(null);

  useEffect(() => {
    if (!canReadAudit) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    settingsClient
      .listAuditLogs({
        page: filters.page,
        limit: filters.limit,
        search: filters.search,
        entityType: filters.entityType,
        actorType: filters.actorType,
        action: filters.action as AuditLogEntryDTO['action'] | undefined,
        actorId: filters.actorId,
        entityId: filters.entityId,
        startDate: filters.startDate,
        endDate: filters.endDate,
        signal: controller.signal,
      })
      .then((res) => {
        if (!controller.signal.aborted) {
          setItems(res.items);
          setTotal(res.total);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [canReadAudit, filters, attempt]);

  if (!canReadAudit) {
    return (
      <Result
        status="403"
        title="Permission required"
        subTitle="You need audit:read permission to inspect centralized audit logs."
      />
    );
  }

  const applyFilters = () => {
    setFilters({
      page: 1,
      limit: filters.limit,
      search: searchDraft.trim() || undefined,
      entityType: entityTypeDraft,
      actorType: actorTypeDraft,
      action: actionDraft.trim() || undefined,
      actorId: actorIdDraft.trim() || undefined,
      entityId: entityIdDraft.trim() || undefined,
      startDate: startDateDraft ? new Date(`${startDateDraft}T00:00:00+05:30`).toISOString() : undefined,
      endDate: endDateDraft ? new Date(`${endDateDraft}T23:59:59+05:30`).toISOString() : undefined,
    });
  };

  const clearFilters = () => {
    setSearchDraft('');
    setEntityTypeDraft(undefined);
    setActorTypeDraft(undefined);
    setActionDraft('');
    setActorIdDraft('');
    setEntityIdDraft('');
    setStartDateDraft('');
    setEndDateDraft('');
    setFilters({ page: 1, limit: 25 });
  };

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card>
        <Space direction="vertical" size={4} style={{ width: '100%' }}>
          <Space>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/settings')}>
              Settings
            </Button>
          </Space>
          <Space align="center">
            <AuditOutlined />
            <Title level={3} style={{ margin: 0 }}>
              Centralized Audit Trail
            </Title>
          </Space>
          <Paragraph type="secondary" style={{ marginBottom: 0 }}>
            Tamper-resistant, append-only audit log explorer (FR-SET-004). Filter by actor, action,
            entity, and date range.
          </Paragraph>
        </Space>
      </Card>

      <Card>
        <Row gutter={[12, 12]}>
          <Col xs={24} md={8}>
            <Input
              aria-label="Search audit logs"
              placeholder="Search action, actor, target label, or reason..."
              prefix={<SearchOutlined />}
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              onPressEnter={applyFilters}
            />
          </Col>
          <Col xs={12} md={4}>
            <Select
              aria-label="Filter by entity type"
              placeholder="Entity type"
              allowClear
              style={{ width: '100%' }}
              value={entityTypeDraft}
              onChange={setEntityTypeDraft}
              options={ENTITY_TYPES.map((t) => ({ label: t, value: t }))}
            />
          </Col>
          <Col xs={12} md={4}>
            <Select
              aria-label="Filter by actor type"
              placeholder="Actor type"
              allowClear
              style={{ width: '100%' }}
              value={actorTypeDraft}
              onChange={setActorTypeDraft}
              options={ACTOR_TYPES.map((t) => ({ label: t, value: t }))}
            />
          </Col>
          <Col xs={12} md={4}>
            <Input
              aria-label="Filter by action code"
              placeholder="Action code"
              value={actionDraft}
              onChange={(e) => setActionDraft(e.target.value)}
              onPressEnter={applyFilters}
            />
          </Col>
          <Col xs={12} md={4}>
            <Input
              aria-label="Filter by actor ID"
              placeholder="Actor ID"
              value={actorIdDraft}
              onChange={(e) => setActorIdDraft(e.target.value)}
              onPressEnter={applyFilters}
            />
          </Col>
          <Col xs={12} md={4}>
            <Input
              aria-label="Filter by entity ID"
              placeholder="Entity ID"
              value={entityIdDraft}
              onChange={(e) => setEntityIdDraft(e.target.value)}
              onPressEnter={applyFilters}
            />
          </Col>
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
          <Col xs={24} md={12}>
            <Space>
              <Button type="primary" icon={<SearchOutlined />} onClick={applyFilters}>
                Apply Filters
              </Button>
              <Button icon={<ClearOutlined />} onClick={clearFilters}>
                Clear
              </Button>
            </Space>
          </Col>
        </Row>

        <div style={{ marginTop: 16 }}>
          {loading ? (
            <Skeleton active paragraph={{ rows: 5 }} />
          ) : error ? (
            <Alert
              type="error"
              showIcon
              message="Failed to load audit logs"
              description={error instanceof ApiError ? error.message : 'Unexpected request error'}
              action={
                <Button size="small" onClick={() => setAttempt((v) => v + 1)}>
                  Retry
                </Button>
              }
            />
          ) : items.length === 0 ? (
            <Empty description="No audit log entries match the selected filters" />
          ) : (
            <Table<AuditLogEntryDTO>
              rowKey="id"
              size="small"
              scroll={{ x: 960 }}
              dataSource={items}
              pagination={{
                current: filters.page,
                pageSize: filters.limit,
                total,
                showSizeChanger: true,
                pageSizeOptions: [10, 25, 50, 100],
                onChange: (page, pageSize) =>
                  setFilters((prev) => ({ ...prev, page, limit: pageSize })),
              }}
              columns={[
                {
                  title: 'Timestamp (IST)',
                  dataIndex: 'timestamp',
                  key: 'timestamp',
                  width: 190,
                  render: (val: string) => <Text>{formatUtcInIst(val)}</Text>,
                },
                {
                  title: 'Action',
                  dataIndex: 'action',
                  key: 'action',
                  width: 240,
                  render: (action: string) => <Tag color="geekblue">{action}</Tag>,
                },
                {
                  title: 'Actor',
                  key: 'actor',
                  width: 200,
                  render: (_: unknown, record: AuditLogEntryDTO) => (
                    <Space direction="vertical" size={0}>
                      <Tag>{record.actor.type}</Tag>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {record.actor.email || record.actor.name || record.actor.id || 'SYSTEM'}
                      </Text>
                    </Space>
                  ),
                },
                {
                  title: 'Target',
                  key: 'target',
                  width: 210,
                  render: (_: unknown, record: AuditLogEntryDTO) => (
                    <Space direction="vertical" size={0}>
                      <Text strong>{record.target.entityType}</Text>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {record.target.label || record.target.entityId || '—'}
                      </Text>
                    </Space>
                  ),
                },
                {
                  title: 'Reason',
                  dataIndex: 'reason',
                  key: 'reason',
                  ellipsis: true,
                  render: (reason?: string) => reason || '—',
                },
                {
                  title: 'Inspect',
                  key: 'inspect',
                  width: 90,
                  fixed: 'right',
                  render: (_: unknown, record: AuditLogEntryDTO) => (
                    <Button
                      size="small"
                      type="text"
                      icon={<EyeOutlined />}
                      onClick={() => setSelectedEntry(record)}
                    >
                      Details
                    </Button>
                  ),
                },
              ]}
            />
          )}
        </div>
      </Card>

      <Drawer
        title={selectedEntry ? `Audit Entry — ${selectedEntry.action}` : 'Audit Entry'}
        open={Boolean(selectedEntry)}
        onClose={() => setSelectedEntry(null)}
        width={600}
      >
        {selectedEntry && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Descriptions bordered column={1} size="small">
              <Descriptions.Item label="Entry ID">{selectedEntry.id}</Descriptions.Item>
              <Descriptions.Item label="Timestamp (IST)">
                {formatUtcInIst(selectedEntry.timestamp)}
              </Descriptions.Item>
              <Descriptions.Item label="Action">{selectedEntry.action}</Descriptions.Item>
              <Descriptions.Item label="Actor">
                {selectedEntry.actor.type} / {selectedEntry.actor.id || '—'}{' '}
                {selectedEntry.actor.email ? `(${selectedEntry.actor.email})` : ''}
              </Descriptions.Item>
              <Descriptions.Item label="Target">
                {selectedEntry.target.entityType} / {selectedEntry.target.entityId || '—'}{' '}
                {selectedEntry.target.label ? `— ${selectedEntry.target.label}` : ''}
              </Descriptions.Item>
              <Descriptions.Item label="Reason">{selectedEntry.reason || '—'}</Descriptions.Item>
              <Descriptions.Item label="Correlation ID">
                {selectedEntry.metadata?.correlationId || '—'}
              </Descriptions.Item>
            </Descriptions>

            {selectedEntry.changes && selectedEntry.changes.length > 0 && (
              <Card size="small" title="Field Changes">
                <Table
                  rowKey="field"
                  size="small"
                  pagination={false}
                  dataSource={selectedEntry.changes}
                  columns={[
                    { title: 'Field', dataIndex: 'field', key: 'field' },
                    {
                      title: 'Old Value',
                      dataIndex: 'oldValue',
                      key: 'oldValue',
                      render: (v: unknown) => (
                        <Text code>{v === null || v === undefined ? 'null' : JSON.stringify(v)}</Text>
                      ),
                    },
                    {
                      title: 'New Value',
                      dataIndex: 'newValue',
                      key: 'newValue',
                      render: (v: unknown) => (
                        <Text code>{v === null || v === undefined ? 'null' : JSON.stringify(v)}</Text>
                      ),
                    },
                  ]}
                />
              </Card>
            )}
          </Space>
        )}
      </Drawer>
    </Space>
  );
}
