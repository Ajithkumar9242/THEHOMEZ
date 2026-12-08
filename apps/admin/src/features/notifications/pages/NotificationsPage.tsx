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
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  EditOutlined,
  NotificationOutlined,
  PlusOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  PermissionCode,
  type INotificationChannelStatus,
  type INotificationLogEntry,
  type INotificationTemplate,
  type NotificationChannel,
  type NotificationDeliveryStatus,
} from '@thehomez/shared-types';
import { useAuth } from '../../../providers/AuthProvider.js';
import { ApiError } from '../../../services/api-client.js';
import { notificationsClient } from '../api/notifications-client.js';
import { TemplateFormDrawer } from '../components/TemplateFormDrawer.js';

const { Paragraph, Text, Title } = Typography;

export function NotificationsPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.roles?.includes('SUPER_ADMIN') ?? false;
  const canRead =
    isSuperAdmin ||
    user?.permissions.includes(PermissionCode.SETTINGS_WRITE) === true ||
    user?.permissions.includes(PermissionCode.AUDIT_READ) === true;
  const canWrite =
    isSuperAdmin || user?.permissions.includes(PermissionCode.SETTINGS_WRITE) === true;

  // Templates state
  const [templates, setTemplates] = useState<INotificationTemplate[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [templatesError, setTemplatesError] = useState<unknown>(null);
  const [channelFilter, setChannelFilter] = useState<NotificationChannel | undefined>();
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [attempt, setAttempt] = useState(0);

  // Channels state
  const [channels, setChannels] = useState<INotificationChannelStatus[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(true);

  // Delivery logs state
  const [logs, setLogs] = useState<INotificationLogEntry[]>([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsPage, setLogsPage] = useState(1);
  const [logsChannel, setLogsChannel] = useState<NotificationChannel | undefined>();
  const [logsStatus, setLogsStatus] = useState<NotificationDeliveryStatus | undefined>();
  const [logsLoading, setLogsLoading] = useState(true);

  // Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('create');
  const [selectedTemplate, setSelectedTemplate] = useState<INotificationTemplate | null>(null);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    setTemplatesLoading(true);
    setTemplatesError(null);
    notificationsClient
      .listTemplates({
        channel: channelFilter,
        search: search || undefined,
        signal: controller.signal,
      })
      .then((res) => {
        if (!controller.signal.aborted) setTemplates(res);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setTemplatesError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setTemplatesLoading(false);
      });
    return () => controller.abort();
  }, [canRead, channelFilter, search, attempt]);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    setChannelsLoading(true);
    notificationsClient
      .getChannels({ signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) setChannels(res);
      })
      .catch(() => {
        if (!controller.signal.aborted) setChannels([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setChannelsLoading(false);
      });
    return () => controller.abort();
  }, [canRead]);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    setLogsLoading(true);
    notificationsClient
      .listLogs({
        page: logsPage,
        limit: 25,
        channel: logsChannel,
        status: logsStatus,
        signal: controller.signal,
      })
      .then((res) => {
        if (!controller.signal.aborted) {
          setLogs(res.items);
          setLogsTotal(res.total);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLogs([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLogsLoading(false);
      });
    return () => controller.abort();
  }, [canRead, logsPage, logsChannel, logsStatus]);

  if (!canRead) {
    return (
      <Result
        status="403"
        title="Permission required"
        subTitle="You need settings:write or audit:read permission to access Notifications Administration."
      />
    );
  }

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card>
        <Row justify="space-between" align="middle" gutter={[16, 16]}>
          <Col>
            <Space direction="vertical" size={4}>
              <Space align="center">
                <NotificationOutlined />
                <Title level={3} style={{ margin: 0 }}>
                  Notifications Administration
                </Title>
              </Space>
              <Paragraph type="secondary" style={{ marginBottom: 0 }}>
                Manage event-driven notification templates (`SMS`, `EMAIL`, `PUSH`), preview variable
                rendering, and inspect channel readiness and delivery attempts.
              </Paragraph>
            </Space>
          </Col>
          {canWrite && (
            <Col>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => {
                  setDrawerMode('create');
                  setSelectedTemplate(null);
                  setDrawerOpen(true);
                }}
              >
                Create Template
              </Button>
            </Col>
          )}
        </Row>
      </Card>

      <Card>
        <Tabs
          items={[
            {
              key: 'templates',
              label: 'Templates',
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <Row gutter={[12, 12]}>
                    <Col xs={24} md={10}>
                      <Input
                        aria-label="Search templates"
                        placeholder="Search by template code, event code, or name..."
                        prefix={<SearchOutlined />}
                        value={searchDraft}
                        onChange={(e) => setSearchDraft(e.target.value)}
                        onPressEnter={() => setSearch(searchDraft.trim())}
                      />
                    </Col>
                    <Col xs={12} md={6}>
                      <Select
                        aria-label="Filter templates by channel"
                        placeholder="All channels"
                        allowClear
                        style={{ width: '100%' }}
                        value={channelFilter}
                        onChange={setChannelFilter}
                        options={[
                          { label: 'SMS', value: 'SMS' },
                          { label: 'EMAIL', value: 'EMAIL' },
                          { label: 'PUSH', value: 'PUSH' },
                        ]}
                      />
                    </Col>
                    <Col xs={12} md={8}>
                      <Button type="primary" onClick={() => setSearch(searchDraft.trim())}>
                        Apply
                      </Button>
                    </Col>
                  </Row>

                  {templatesLoading ? (
                    <Skeleton active paragraph={{ rows: 4 }} />
                  ) : templatesError ? (
                    <Alert
                      type="error"
                      showIcon
                      message="Failed to load notification templates"
                      description={
                        templatesError instanceof ApiError
                          ? templatesError.message
                          : 'Unexpected request error'
                      }
                    />
                  ) : templates.length === 0 ? (
                    <Empty description="No notification templates configured yet" />
                  ) : (
                    <Table<INotificationTemplate>
                      rowKey="id"
                      size="small"
                      dataSource={templates}
                      columns={[
                        {
                          title: 'Code',
                          dataIndex: 'code',
                          key: 'code',
                          render: (code: string) => <Text strong>{code}</Text>,
                        },
                        { title: 'Event', dataIndex: 'eventCode', key: 'eventCode' },
                        { title: 'Name', dataIndex: 'name', key: 'name' },
                        {
                          title: 'Channel',
                          dataIndex: 'channel',
                          key: 'channel',
                          render: (ch: NotificationChannel) => <Tag color="blue">{ch}</Tag>,
                        },
                        {
                          title: 'Variables',
                          dataIndex: 'variables',
                          key: 'variables',
                          render: (vars: string[]) =>
                            vars.length > 0
                              ? vars.map((v) => <Tag key={v}>{`{{${v}}}`}</Tag>)
                              : '—',
                        },
                        {
                          title: 'Status',
                          dataIndex: 'isActive',
                          key: 'isActive',
                          render: (active: boolean) => (
                            <Tag color={active ? 'green' : 'default'}>
                              {active ? 'Active' : 'Inactive'}
                            </Tag>
                          ),
                        },
                        {
                          title: 'Actions',
                          key: 'actions',
                          render: (_: unknown, record: INotificationTemplate) =>
                            canWrite ? (
                              <Button
                                size="small"
                                type="text"
                                icon={<EditOutlined />}
                                onClick={() => {
                                  setDrawerMode('edit');
                                  setSelectedTemplate(record);
                                  setDrawerOpen(true);
                                }}
                              >
                                Edit
                              </Button>
                            ) : null,
                        },
                      ]}
                    />
                  )}
                </Space>
              ),
            },
            {
              key: 'channels',
              label: 'Channels & Governance',
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <Alert
                    type="info"
                    showIcon
                    message="Decision #18 (Notification Consent & Language Preferences) — TBD"
                    description="Per the Business Decisions Register, customer/partner consent preferences, language localization, retry policies, and retention periods remain blocked pending stakeholder approval and are not configurable here."
                  />
                  {channelsLoading ? (
                    <Skeleton active paragraph={{ rows: 3 }} />
                  ) : (
                    <Row gutter={[16, 16]}>
                      {channels.map((ch) => (
                        <Col xs={24} md={8} key={ch.channel}>
                          <Card
                            title={ch.channel}
                            extra={
                              <Tag
                                color={
                                  ch.status === 'CONFIGURED'
                                    ? 'green'
                                    : ch.status === 'STUB'
                                      ? 'gold'
                                      : 'default'
                                }
                              >
                                {ch.status}
                              </Tag>
                            }
                          >
                            <Paragraph strong style={{ marginBottom: 4 }}>
                              {ch.provider}
                            </Paragraph>
                            <Paragraph type="secondary" style={{ marginBottom: 0 }}>
                              {ch.notes}
                            </Paragraph>
                          </Card>
                        </Col>
                      ))}
                    </Row>
                  )}
                </Space>
              ),
            },
            {
              key: 'logs',
              label: 'Delivery History',
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <Row gutter={[12, 12]}>
                    <Col xs={12} md={6}>
                      <Select
                        aria-label="Filter logs by channel"
                        placeholder="All channels"
                        allowClear
                        style={{ width: '100%' }}
                        value={logsChannel}
                        onChange={(v) => {
                          setLogsPage(1);
                          setLogsChannel(v);
                        }}
                        options={[
                          { label: 'SMS', value: 'SMS' },
                          { label: 'EMAIL', value: 'EMAIL' },
                          { label: 'PUSH', value: 'PUSH' },
                        ]}
                      />
                    </Col>
                    <Col xs={12} md={6}>
                      <Select
                        aria-label="Filter logs by status"
                        placeholder="All statuses"
                        allowClear
                        style={{ width: '100%' }}
                        value={logsStatus}
                        onChange={(v) => {
                          setLogsPage(1);
                          setLogsStatus(v);
                        }}
                        options={[
                          { label: 'SENT', value: 'SENT' },
                          { label: 'FAILED', value: 'FAILED' },
                          { label: 'SKIPPED', value: 'SKIPPED' },
                          { label: 'STUBBED', value: 'STUBBED' },
                        ]}
                      />
                    </Col>
                  </Row>
                  {logsLoading ? (
                    <Skeleton active paragraph={{ rows: 4 }} />
                  ) : logs.length === 0 ? (
                    <Empty description="No notification delivery attempts recorded" />
                  ) : (
                    <Table<INotificationLogEntry>
                      rowKey="id"
                      size="small"
                      dataSource={logs}
                      pagination={{
                        current: logsPage,
                        pageSize: 25,
                        total: logsTotal,
                        onChange: setLogsPage,
                      }}
                      columns={[
                        { title: 'Timestamp', dataIndex: 'timestamp', key: 'timestamp' },
                        { title: 'Event', dataIndex: 'eventCode', key: 'eventCode' },
                        { title: 'Channel', dataIndex: 'channel', key: 'channel' },
                        { title: 'Provider', dataIndex: 'provider', key: 'provider' },
                        { title: 'Recipient', dataIndex: 'recipientMasked', key: 'recipientMasked' },
                        {
                          title: 'Status',
                          dataIndex: 'status',
                          key: 'status',
                          render: (status: NotificationDeliveryStatus) => (
                            <Tag
                              color={
                                status === 'SENT'
                                  ? 'green'
                                  : status === 'FAILED'
                                    ? 'red'
                                    : 'gold'
                              }
                            >
                              {status}
                            </Tag>
                          ),
                        },
                      ]}
                    />
                  )}
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <TemplateFormDrawer
        open={drawerOpen}
        mode={drawerMode}
        template={selectedTemplate}
        onClose={() => setDrawerOpen(false)}
        onSuccess={(saved) => {
          message.success(`Template ${saved.code} saved`);
          setAttempt((v) => v + 1);
        }}
      />
    </Space>
  );
}
