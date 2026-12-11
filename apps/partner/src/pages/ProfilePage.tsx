import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Empty,
  List,
  Skeleton,
  Space,
  Tag,
  Typography,
} from 'antd';
import { FiArrowRight, FiRefreshCw, FiShield } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';
import type { IAuthUser, IPartnerServiceAreaItem } from '@thehomez/shared-types';
import { useAuth } from '../providers/AuthProvider.tsx';
import { ApiError, partnerAuthApi } from '../services/api-client.ts';
import { serviceAreasApi } from '../features/service-areas/api/service-areas-client.ts';

export function ProfilePage() {
  const { user: contextUser } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [profileUser, setProfileUser] = useState<IAuthUser | null>(contextUser);
  const [serviceAreas, setServiceAreas] = useState<IPartnerServiceAreaItem[]>([]);

  useEffect(() => {
    const partnerId = contextUser?.partnerId;
    if (!partnerId) {
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    void Promise.allSettled([
      partnerAuthApi.me(),
      serviceAreasApi.listAssigned(partnerId, controller.signal),
    ]).then(([meRes, areasRes]) => {
      if (controller.signal.aborted) return;

      const errors: string[] = [];

      if (meRes.status === 'fulfilled') {
        setProfileUser(meRes.value);
      } else {
        setProfileUser(contextUser);
        errors.push(
          meRes.reason instanceof ApiError
            ? meRes.reason.message
            : 'Unable to refresh operator profile.',
        );
      }

      if (areasRes.status === 'fulfilled') {
        setServiceAreas(Array.isArray(areasRes.value) ? areasRes.value : []);
      } else if (!(areasRes.reason instanceof DOMException && areasRes.reason.name === 'AbortError')) {
        setServiceAreas([]);
        errors.push(
          areasRes.reason instanceof ApiError
            ? areasRes.reason.message
            : 'Unable to load assigned service areas.',
        );
      }

      setError(errors.length > 0 ? errors.join(' ') : null);
      setLoading(false);
    });

    return () => controller.abort();
  }, [contextUser, reloadTick]);

  const user = profileUser || contextUser;

  return (
    <Space direction="vertical" size={20} style={{ width: '100%' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>
            Partner Profile &amp; Account
          </Typography.Title>
          <Typography.Text type="secondary">
            Read-only account identity from <code>GET /api/v1/auth/me</code> and assigned
            service areas.
          </Typography.Text>
        </div>

        <Space size={8}>
          <Tag color="green" style={{ marginInlineEnd: 0, fontWeight: 600 }}>
            {user?.status || 'ACTIVE'}
          </Tag>
          <Button
            icon={<FiRefreshCw size={14} aria-hidden="true" />}
            onClick={() => setReloadTick((t) => t + 1)}
            aria-label="Refresh profile"
          >
            Refresh
          </Button>
        </Space>
      </div>

      <Alert
        type="info"
        showIcon
        icon={<FiShield size={16} aria-hidden="true" />}
        message="Admin-managed business profile & KYC"
        description="Organization details (business name, legal name, delivery mode), account status, KYC verification documents, and RBAC permissions are managed exclusively by TheHomez Operations. Self-service profile editing and Partner business-profile endpoints are not enabled in the backend."
      />

      {error ? (
        <Alert
          type="warning"
          showIcon
          message="Some profile details could not be refreshed"
          description={error}
          action={
            <Button size="small" onClick={() => setReloadTick((t) => t + 1)}>
              Retry
            </Button>
          }
        />
      ) : null}

      <Card className="partner-card" title="Operator Identity (Read-Only)">
        {loading ? (
          <Skeleton active paragraph={{ rows: 4 }} />
        ) : (
          <div style={{ overflowX: 'auto' }}>
          <Descriptions column={{ xs: 1, lg: 2 }} bordered size="small">
            <Descriptions.Item label="Operator Name">
              {user?.name || 'Not set'}
            </Descriptions.Item>
            <Descriptions.Item label="Registered Phone">
              {user?.phone || '--'}
            </Descriptions.Item>
            <Descriptions.Item label="Email">{user?.email || 'Not set'}</Descriptions.Item>
            <Descriptions.Item label="Partner Tenant ID">
              <code>{user?.partnerId || '--'}</code>
            </Descriptions.Item>
            <Descriptions.Item label="Account Type">
              <Tag color="volcano" style={{ marginInlineEnd: 0 }}>
                {user?.userType}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Account Status (Admin-Controlled)">
              <Tag color="green" style={{ marginInlineEnd: 0 }}>
                {user?.status}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Last Login">
              {user?.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : '--'}
            </Descriptions.Item>
            <Descriptions.Item label="Member Since">
              {user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : '--'}
            </Descriptions.Item>
            <Descriptions.Item label="Assigned Roles" span={{ xs: 1, lg: 2 }}>
              <Space size={4} wrap>
                {(user?.roles || []).length > 0 ? (
                  user?.roles.map((role) => (
                    <Tag key={role} color="blue" style={{ marginInlineEnd: 0 }}>
                      {role}
                    </Tag>
                  ))
                ) : (
                  <Typography.Text type="secondary">None</Typography.Text>
                )}
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label="Effective Permissions" span={{ xs: 1, lg: 2 }}>
              <Space size={4} wrap>
                {(user?.permissions || []).length > 0 ? (
                  user?.permissions.map((perm) => (
                    <Tag key={perm} style={{ marginInlineEnd: 0 }}>
                      {perm}
                    </Tag>
                  ))
                ) : (
                  <Typography.Text type="secondary">No permissions resolved</Typography.Text>
                )}
              </Space>
            </Descriptions.Item>
          </Descriptions>
          </div>
        )}
      </Card>

      <Card
        className="partner-card"
        title="Assigned Service Areas (Admin-Controlled)"
        extra={
          <Button
            type="link"
            size="small"
            icon={<FiArrowRight size={13} aria-hidden="true" />}
            iconPosition="end"
            onClick={() => navigate('/service-areas')}
            style={{ paddingInline: 0 }}
          >
            View Service Areas
          </Button>
        }
      >
        {loading ? (
          <Skeleton active paragraph={{ rows: 3 }} />
        ) : serviceAreas.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No service areas currently assigned to this partner account."
          />
        ) : (
          <List
            size="small"
            dataSource={serviceAreas}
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
                      {area.code} &middot; {area.city}, {area.state} &middot; {area.pincodesCount}{' '}
                      PIN code(s)
                    </Typography.Text>
                  }
                />
              </List.Item>
            )}
          />
        )}
      </Card>
    </Space>
  );
}
