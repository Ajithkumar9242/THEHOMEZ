import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Result,
  Row,
  Skeleton,
  Space,
  Tag,
  Typography,
} from 'antd';
import { ReloadOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { PermissionCode } from '@thehomez/shared-types';
import { useAuth } from '../../../providers/AuthProvider.js';
import { ApiError } from '../../../services/api-client.js';
import { roleClient, type IRoleCatalogueItem } from '../api/role-client.js';

const { Paragraph, Text, Title } = Typography;

function RoleCard({ role }: { role: IRoleCatalogueItem }) {
  return (
    <Card
      className="role-catalogue-card"
      title={
        <Space direction="vertical" size={0}>
          <Text strong>{role.name || role.code}</Text>
          <Text type="secondary" code>
            {role.code}
          </Text>
        </Space>
      }
      extra={
        <Space size={4}>
          <Tag color={role.isSystemManaged ? 'blue' : 'default'}>{role.userType}</Tag>
          <Tag color={role.isSystemManaged ? 'purple' : 'default'}>
            {role.isSystemManaged ? 'System-Managed' : 'Read-Only'}
          </Tag>
        </Space>
      }
    >
      {role.description ? <Paragraph>{role.description}</Paragraph> : null}
      <Space size={[6, 8]} wrap aria-label={`${role.code} permissions`}>
        {role.permissions.length > 0 ? (
          role.permissions.map((permission) => (
            <Tag key={permission} color="geekblue">
              {permission}
            </Tag>
          ))
        ) : (
          <Text type="secondary">No permissions assigned</Text>
        )}
      </Space>
    </Card>
  );
}

export function RoleCataloguePage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.roles?.includes('SUPER_ADMIN') ?? false;
  const canManageRoles =
    isSuperAdmin || user?.permissions.includes(PermissionCode.RBAC_MANAGE) === true;
  const [roles, setRoles] = useState<IRoleCatalogueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!canManageRoles) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    setAccessDenied(false);

    void roleClient
      .list(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setRoles(items);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setRoles([]);
        if (error instanceof ApiError && error.status === 403) {
          setAccessDenied(true);
        } else {
          setFailed(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [attempt, canManageRoles]);

  if (!canManageRoles) {
    return (
      <Result
        status="403"
        title="Permission required"
        subTitle="The RBAC_MANAGE permission is required to view the Role Catalogue."
      />
    );
  }

  return (
    <main className="role-catalogue-page" aria-label="Role Catalogue">
      <Space direction="vertical" size={20} style={{ width: '100%' }}>
        <header>
          <Space align="start" size={12}>
            <SafetyCertificateOutlined aria-hidden="true" style={{ fontSize: 26, marginTop: 6 }} />
            <div>
              <Text type="secondary">ACCESS GOVERNANCE</Text>
              <Title level={1} style={{ margin: '4px 0 0' }}>
                Role Catalogue
              </Title>
              <Paragraph type="secondary" style={{ marginBottom: 0 }}>
                View the roles available in the system and the permissions assigned to each role.
              </Paragraph>
            </div>
          </Space>
        </header>

        <Alert
          type="info"
          showIcon
          message="Read-Only Access Governance"
          description="System-managed roles and permission matrices are centrally governed and cannot be edited or escalated from the Admin UI. Staff role assignments are managed outside this directory."
        />

        {accessDenied ? (
          <Alert
            type="error"
            showIcon
            message="Access denied"
            description="The server requires RBAC_MANAGE permission to return role information."
          />
        ) : failed ? (
          <Alert
            type="error"
            showIcon
            message="Unable to load roles"
            description="The Role Catalogue could not be loaded. Please try again."
            action={
              <Button icon={<ReloadOutlined />} onClick={() => setAttempt((value) => value + 1)}>
                Retry
              </Button>
            }
          />
        ) : loading ? (
          <Row gutter={[16, 16]} aria-label="Loading roles" aria-busy="true">
            {[0, 1, 2].map((item) => (
              <Col xs={24} md={12} xl={8} key={item}>
                <Card>
                  <Skeleton active paragraph={{ rows: 3 }} />
                </Card>
              </Col>
            ))}
          </Row>
        ) : roles.length === 0 ? (
          <Card>
            <Empty description="No roles are available." />
          </Card>
        ) : (
          <Row gutter={[16, 16]}>
            {roles.map((role) => (
              <Col xs={24} md={12} xl={8} key={role.code}>
                <RoleCard role={role} />
              </Col>
            ))}
          </Row>
        )}
      </Space>
    </main>
  );
}
