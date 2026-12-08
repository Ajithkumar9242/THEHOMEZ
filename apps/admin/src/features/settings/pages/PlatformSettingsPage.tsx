import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Result,
  Row,
  Skeleton,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  AuditOutlined,
  BuildOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import {
  PermissionCode,
  type IPlatformSettingsOverview,
  type IPendingBusinessDecisionItem,
} from '@thehomez/shared-types';
import { useAuth } from '../../../providers/AuthProvider.js';
import { ApiError } from '../../../services/api-client.js';
import { settingsClient } from '../api/settings-client.js';

const { Paragraph, Text, Title } = Typography;

export function PlatformSettingsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const isSuperAdmin = user?.roles?.includes('SUPER_ADMIN') ?? false;
  const canReadOverview =
    isSuperAdmin ||
    user?.permissions.includes(PermissionCode.SETTINGS_WRITE) === true ||
    user?.permissions.includes(PermissionCode.AUDIT_READ) === true ||
    user?.permissions.includes(PermissionCode.RBAC_MANAGE) === true;
  const canReadAudit =
    isSuperAdmin || user?.permissions.includes(PermissionCode.AUDIT_READ) === true;
  const canManageRbac =
    isSuperAdmin || user?.permissions.includes(PermissionCode.RBAC_MANAGE) === true;
  const canReadServiceAreas =
    isSuperAdmin || user?.permissions.includes(PermissionCode.SERVICE_AREA_READ) === true;

  const [overview, setOverview] = useState<IPlatformSettingsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!canReadOverview) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    settingsClient
      .getOverview({ signal: controller.signal })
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
  }, [canReadOverview, attempt]);

  if (!canReadOverview) {
    return (
      <Result
        status="403"
        title="Permission required"
        subTitle="You do not have permission to view platform settings and governance controls."
      />
    );
  }

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card>
        <Space direction="vertical" size={4}>
          <Space align="center">
            <SettingOutlined />
            <Title level={3} style={{ margin: 0 }}>
              Platform Settings & Governance
            </Title>
          </Space>
          <Paragraph type="secondary" style={{ marginBottom: 0 }}>
            Non-secret runtime governance invariants, administrative modules, and pending stakeholder
            configuration decisions.
          </Paragraph>
        </Space>
      </Card>

      <Row gutter={[16, 16]}>
        {canReadAudit && (
          <Col xs={24} md={8}>
            <Card
              title={
                <Space>
                  <AuditOutlined />
                  <span>Centralized Audit Trail</span>
                </Space>
              }
              extra={
                <Button type="link" onClick={() => navigate('/settings/audit-logs')}>
                  Open Explorer
                </Button>
              }
            >
              <Paragraph type="secondary" style={{ marginBottom: 0 }}>
                Search tamper-resistant administrative and system audit records by actor, action,
                entity, and date range.
              </Paragraph>
            </Card>
          </Col>
        )}

        {canManageRbac && (
          <Col xs={24} md={8}>
            <Card
              title={
                <Space>
                  <SafetyCertificateOutlined />
                  <span>Role Catalogue</span>
                </Space>
              }
              extra={
                <Button type="link" onClick={() => navigate('/settings/roles')}>
                  View Roles
                </Button>
              }
            >
              <Paragraph type="secondary" style={{ marginBottom: 0 }}>
                Inspect system-managed staff and partner roles and their assigned permission
                capabilities.
              </Paragraph>
            </Card>
          </Col>
        )}

        {canReadServiceAreas && (
          <Col xs={24} md={8}>
            <Card
              title={
                <Space>
                  <BuildOutlined />
                  <span>Service Areas</span>
                </Space>
              }
              extra={
                <Button type="link" onClick={() => navigate('/service-areas')}>
                  Manage Areas
                </Button>
              }
            >
              <Paragraph type="secondary" style={{ marginBottom: 0 }}>
                Configure active delivery hubs, postal PIN mappings, and serviceability boundaries.
              </Paragraph>
            </Card>
          </Col>
        )}
      </Row>

      <Card
        title="Approved Runtime Invariants"
        extra={
          <Button icon={<ReloadOutlined />} onClick={() => setAttempt((v) => v + 1)}>
            Refresh
          </Button>
        }
      >
        {loading ? (
          <Skeleton active paragraph={{ rows: 3 }} />
        ) : error ? (
          <Alert
            type="error"
            showIcon
            message="Failed to load runtime governance overview"
            description={error instanceof ApiError ? error.message : 'Unexpected request error'}
            action={
              <Button size="small" onClick={() => setAttempt((v) => v + 1)}>
                Retry
              </Button>
            }
          />
        ) : overview ? (
          <Descriptions bordered column={{ xs: 1, sm: 2 }} size="small">
            <Descriptions.Item label="Environment">
              <Tag color="blue">{overview.runtime.environment}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Scheduling Timezone (Decision #52)">
              <Tag color="green">{overview.runtime.schedulingTimezone}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Max Quantity Precision (Decision #28)">
              {overview.runtime.maxQuantityPrecision} decimal places
            </Descriptions.Item>
            <Descriptions.Item label="OTP Provider">
              <Tag>{overview.runtime.otpProvider}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Private Storage Provider">
              <Tag>{overview.runtime.storageProvider}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="API Rate Limit">
              {overview.runtime.rateLimitMaxRequests} req /{' '}
              {Math.round(overview.runtime.rateLimitWindowMs / 60000)} min
            </Descriptions.Item>
          </Descriptions>
        ) : null}
      </Card>

      {overview && (
        <Card title="FR-SET-001 Settings Blocked Pending Business Decisions">
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message="Governance Policy"
            description="In accordance with the Business Decisions Register, settings without stakeholder sign-off are intentionally not exposed as mutable toggles."
          />
          <Table<IPendingBusinessDecisionItem>
            rowKey="decisionId"
            size="small"
            pagination={false}
            dataSource={overview.pendingDecisions}
            columns={[
              {
                title: 'Decision',
                dataIndex: 'decisionId',
                key: 'decisionId',
                width: 90,
                render: (id: number) => <Text strong>#{id}</Text>,
              },
              { title: 'Topic', dataIndex: 'title', key: 'title' },
              {
                title: 'Status',
                dataIndex: 'status',
                key: 'status',
                width: 110,
                render: (status: string) => (
                  <Tag color={status === 'PROPOSED' ? 'gold' : 'default'}>{status}</Tag>
                ),
              },
              { title: 'Owner', dataIndex: 'owner', key: 'owner', width: 170 },
              { title: 'Blocked Settings Scope', dataIndex: 'blockedScope', key: 'blockedScope' },
            ]}
          />
        </Card>
      )}
    </Space>
  );
}
