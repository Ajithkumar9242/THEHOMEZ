import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Popconfirm,
  Segmented,
  Space,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  FiLogOut,
  FiMoon,
  FiShield,
  FiSun,
} from 'react-icons/fi';
import { useAuth } from '../providers/AuthProvider.tsx';
import { useThemeMode, type ThemeMode } from '../providers/ThemeProvider.tsx';
import { ApiError } from '../services/api-client.ts';

export function SettingsPage() {
  const { user, signOut, signOutAll } = useAuth();
  const { mode, setMode } = useThemeMode();
  const [msgApi, contextHolder] = message.useMessage();
  const [signingOut, setSigningOut] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  const handleSignOutAll = async () => {
    setSigningOutAll(true);
    try {
      await signOutAll();
      void msgApi.success('Signed out from all devices.');
    } catch (err) {
      void msgApi.error(
        err instanceof ApiError ? err.message : 'Unable to revoke all sessions.',
      );
    } finally {
      setSigningOutAll(false);
    }
  };

  return (
    <Space direction="vertical" size={20} style={{ width: '100%' }}>
      {contextHolder}

      <div>
        <Typography.Title level={3} style={{ margin: 0 }}>
          Settings
        </Typography.Title>
        <Typography.Text type="secondary">
          Manage portal appearance and active session security.
        </Typography.Text>
      </div>

      {/* 1. Appearance */}
      <Card className="partner-card" title="Appearance">
        <Space
          style={{
            width: '100%',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <Typography.Text strong style={{ display: 'block' }}>
              Color Theme
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Stored locally in this browser (<code>thehomez_partner_theme</code>).
            </Typography.Text>
          </div>

          <Segmented<ThemeMode>
            aria-label="Color theme"
            value={mode}
            onChange={(val) => setMode(val)}
            options={[
              {
                value: 'light',
                label: (
                  <Space size={6}>
                    <FiSun size={14} aria-hidden="true" />
                    <span>Light</span>
                  </Space>
                ),
              },
              {
                value: 'dark',
                label: (
                  <Space size={6}>
                    <FiMoon size={14} aria-hidden="true" />
                    <span>Dark</span>
                  </Space>
                ),
              },
            ]}
          />
        </Space>
      </Card>

      {/* 2. Account Information (Read-Only) */}
      <Card className="partner-card" title="Account Information (Read-Only)">
        <Space direction="vertical" size={14} style={{ width: '100%' }}>
          <Alert
            type="info"
            showIcon
            icon={<FiShield size={16} aria-hidden="true" />}
            message="Admin-controlled account governance"
            description="Account status, roles, permissions, KYC verification, and business profile details are managed by TheHomez Operations and cannot be modified here."
          />

          <Descriptions column={{ xs: 1, sm: 2 }} bordered size="small">
            <Descriptions.Item label="Operator">
              {user?.name || user?.phone || '--'}
            </Descriptions.Item>
            <Descriptions.Item label="Registered Phone">
              {user?.phone || '--'}
            </Descriptions.Item>
            <Descriptions.Item label="Partner Tenant ID">
              <code>{user?.partnerId || '--'}</code>
            </Descriptions.Item>
            <Descriptions.Item label="Account Status">
              <Tag color="green" style={{ marginInlineEnd: 0 }}>
                {user?.status || 'ACTIVE'}
              </Tag>
            </Descriptions.Item>
          </Descriptions>
        </Space>
      </Card>

      {/* 3. Session & Security */}
      <Card className="partner-card" title="Session &amp; Security">
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <Descriptions column={{ xs: 1, sm: 2 }} bordered size="small">
            <Descriptions.Item label="Authentication Method">
              Phone OTP (HTTP-only refresh cookie)
            </Descriptions.Item>
            <Descriptions.Item label="Last Login">
              {user?.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : '--'}
            </Descriptions.Item>
          </Descriptions>

          <Space size={12} wrap>
            <Button
              icon={<FiLogOut size={14} aria-hidden="true" />}
              loading={signingOut}
              onClick={() => void handleSignOut()}
            >
              Sign Out (This Device)
            </Button>

            <Popconfirm
              title="Sign out of all devices?"
              description="This revokes all active refresh sessions for your partner operator account across every browser."
              okText="Sign Out All"
              cancelText="Cancel"
              onConfirm={() => void handleSignOutAll()}
            >
              <Button danger loading={signingOutAll}>
                Sign Out of All Devices
              </Button>
            </Popconfirm>
          </Space>
        </Space>
      </Card>
    </Space>
  );
}
