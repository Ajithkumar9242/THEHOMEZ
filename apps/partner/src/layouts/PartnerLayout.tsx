import { useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Breadcrumb,
  Button,
  Drawer,
  Dropdown,
  Empty,
  Grid,
  Layout,
  Menu,
  Popover,
  Space,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  FiBarChart2,
  FiBell,
  FiBox,
  FiGrid,
  FiLogOut,
  FiMapPin,
  FiMenu,
  FiMoon,
  FiPackage,
  FiSettings,
  FiShield,
  FiSun,
  FiUser,
  FiX,
} from 'react-icons/fi';
import { motion } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider.tsx';
import { useThemeMode } from '../providers/ThemeProvider.tsx';

const { Header, Sider, Content } = Layout;

export interface PartnerNavItem {
  key: string;
  label: string;
  icon: React.ReactNode;
  badge?: string;
}

export const PARTNER_NAV_ITEMS: PartnerNavItem[] = [
  { key: '/', label: 'Dashboard', icon: <FiGrid size={16} aria-hidden="true" /> },
  { key: '/orders', label: 'Orders', icon: <FiPackage size={16} aria-hidden="true" />, badge: 'Soon' },
  {
    key: '/availability',
    label: 'Product Availability',
    icon: <FiBox size={16} aria-hidden="true" />,
  },
  {
    key: '/service-areas',
    label: 'Service Areas',
    icon: <FiMapPin size={16} aria-hidden="true" />,
  },
  {
    key: '/notifications',
    label: 'Notifications',
    icon: <FiBell size={16} aria-hidden="true" />,
    badge: 'Soon',
  },
  {
    key: '/reports',
    label: 'Reports',
    icon: <FiBarChart2 size={16} aria-hidden="true" />,
  },
  { key: '/profile', label: 'Profile', icon: <FiUser size={16} aria-hidden="true" /> },
  { key: '/settings', label: 'Settings', icon: <FiSettings size={16} aria-hidden="true" /> },
];

export function PartnerLayout({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const { user, signOut } = useAuth();
  const { mode, toggleMode } = useThemeMode();
  const location = useLocation();
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;

  const activeNav = useMemo(
    () =>
      PARTNER_NAV_ITEMS.find((item) =>
        item.key === '/' ? location.pathname === '/' : location.pathname.startsWith(item.key),
      ) ?? PARTNER_NAV_ITEMS[0]!,
    [location.pathname],
  );

  const handleNavClick = (key: string) => {
    navigate(key);
    if (isMobile) {
      setMobileDrawerOpen(false);
    }
  };

  const menuItems = useMemo(
    () =>
      PARTNER_NAV_ITEMS.map((item) => ({
        key: item.key,
        icon: item.icon,
        label:
          collapsed && !isMobile ? (
            item.label
          ) : (
            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <span>{item.label}</span>
              {item.badge ? <span className="partner-nav-soon-tag">{item.badge}</span> : null}
            </span>
          ),
      })),
    [collapsed, isMobile],
  );

  const displayName = user?.name || user?.phone || 'Partner Operator';
  const shortPartnerId = user?.partnerId ? `${user.partnerId.slice(0, 8)}...` : 'N/A';

  const profileMenuItems = [
    {
      key: 'identity-header',
      disabled: true,
      label: (
        <div style={{ padding: '4px 0', minWidth: 196 }}>
          <Typography.Text strong style={{ display: 'block' }}>
            {displayName}
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
            {user?.phone}
          </Typography.Text>
          <Space size={6} style={{ marginTop: 6 }}>
            <Tag color="volcano" style={{ marginInlineEnd: 0, fontSize: 10, fontWeight: 600 }}>
              PARTNER
            </Tag>
            <Tag style={{ marginInlineEnd: 0, fontSize: 10 }}>Tenant {shortPartnerId}</Tag>
          </Space>
        </div>
      ),
    },
    { type: 'divider' as const },
    {
      key: 'profile',
      icon: <FiUser size={14} aria-hidden="true" />,
      label: 'Partner Profile',
      onClick: () => navigate('/profile'),
    },
    {
      key: 'sign-out',
      icon: <FiLogOut size={14} aria-hidden="true" />,
      danger: true,
      label: 'Sign out',
      onClick: () => void signOut(),
    },
  ];

  const brandLockup = (
    <button
      type="button"
      className="partner-brand-lockup"
      onClick={() => handleNavClick('/')}
      style={{
        width: '100%',
        border: 0,
        background: 'transparent',
        cursor: 'pointer',
        textAlign: 'left',
      }}
      aria-label="Go to Partner Dashboard"
    >
      <span className="partner-brand-mark">H</span>
      {(!collapsed || isMobile) && (
        <span style={{ display: 'flex', flexDirection: 'column' }}>
          <span className="partner-brand-title">
            TheHomez <small>PARTNER</small>
          </span>
          <span className="partner-brand-subtitle">OPERATIONS PORTAL</span>
        </span>
      )}
    </button>
  );

  const notificationContent = (
    <div style={{ width: 260, padding: '4px 0' }}>
      <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
        Partner Notifications
      </Typography.Text>
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Live order &amp; account alerts are coming soon.
          </Typography.Text>
        }
      />
    </div>
  );

  return (
    <Layout className="partner-frame">
      {!isMobile && (
        <Sider
          className="partner-sider"
          collapsible
          collapsed={collapsed}
          onCollapse={setCollapsed}
          trigger={null}
          width={240}
          collapsedWidth={72}
          aria-label="Partner primary navigation"
        >
          {brandLockup}
          <div className="partner-sider-menu-wrapper">
            <Menu
              theme="dark"
              mode="inline"
              selectedKeys={[activeNav.key]}
              onClick={({ key }) => handleNavClick(key)}
              items={menuItems}
            />
          </div>
          {!collapsed && (
            <div className="partner-sidebar-footnote">
              <Space size={6} align="center">
                <FiShield size={14} color="#10b981" aria-hidden="true" />
                <span>Tenant-isolated session</span>
              </Space>
            </div>
          )}
        </Sider>
      )}

      {isMobile && (
        <Drawer
          title={null}
          placement="left"
          closable={false}
          keyboard
          destroyOnClose
          onClose={() => setMobileDrawerOpen(false)}
          open={mobileDrawerOpen}
          styles={{ body: { padding: 0, background: '#0f172a' } }}
          width={260}
        >
          <div className="partner-sider" style={{ height: '100%', minHeight: '100%' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingRight: 12,
              }}
            >
              {brandLockup}
              <Button
                type="text"
                icon={<FiX size={18} color="#94a3b8" aria-hidden="true" />}
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close navigation menu"
              />
            </div>
            <div className="partner-sider-menu-wrapper">
              <Menu
                theme="dark"
                mode="inline"
                selectedKeys={[activeNav.key]}
                onClick={({ key }) => handleNavClick(key)}
                items={menuItems}
              />
            </div>
          </div>
        </Drawer>
      )}

      <Layout style={{ minWidth: 0 }}>
        <Header className="partner-header">
          <div className="partner-header-left">
            <Tooltip
              title={
                isMobile
                  ? 'Open navigation'
                  : collapsed
                    ? 'Expand sidebar'
                    : 'Collapse sidebar'
              }
            >
              <Button
                type="text"
                icon={<FiMenu size={18} aria-hidden="true" />}
                onClick={() =>
                  isMobile ? setMobileDrawerOpen(true) : setCollapsed((prev) => !prev)
                }
                aria-label={
                  isMobile
                    ? 'Open navigation menu'
                    : collapsed
                      ? 'Expand sidebar'
                      : 'Collapse sidebar'
                }
              />
            </Tooltip>

            <Breadcrumb
              items={[
                {
                  title: (
                    <button
                      type="button"
                      onClick={() => navigate('/')}
                      style={{
                        border: 0,
                        background: 'transparent',
                        padding: 0,
                        cursor: 'pointer',
                        color: 'inherit',
                      }}
                    >
                      Partner
                    </button>
                  ),
                },
                { title: activeNav.label },
              ]}
            />
          </div>

          <div className="partner-header-right">
            <Tooltip title={mode === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}>
              <Button
                type="text"
                aria-label={mode === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
                icon={
                  mode === 'light' ? (
                    <FiMoon size={17} aria-hidden="true" />
                  ) : (
                    <FiSun size={17} aria-hidden="true" />
                  )
                }
                onClick={toggleMode}
              />
            </Tooltip>

            <Popover
              content={notificationContent}
              trigger="click"
              placement="bottomRight"
            >
              <Badge dot={false}>
                <Button
                  type="text"
                  aria-label="Notifications"
                  icon={<FiBell size={17} aria-hidden="true" />}
                />
              </Badge>
            </Popover>

            <Dropdown menu={{ items: profileMenuItems }} trigger={['click']} placement="bottomRight">
              <Button
                type="text"
                aria-label="Open partner profile menu"
                style={{ height: 40, paddingInline: 8 }}
              >
                <Space size={8}>
                  <Avatar
                    size="small"
                    style={{ backgroundColor: '#8b2626', fontSize: 12, fontWeight: 600 }}
                  >
                    {displayName.slice(0, 1).toUpperCase()}
                  </Avatar>
                  {!isMobile && (
                    <Typography.Text strong style={{ fontSize: 13 }}>
                      {displayName}
                    </Typography.Text>
                  )}
                </Space>
              </Button>
            </Dropdown>
          </div>
        </Header>

        <Content className="partner-content">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="partner-page-container"
          >
            {children}
          </motion.div>
        </Content>
      </Layout>
    </Layout>
  );
}
