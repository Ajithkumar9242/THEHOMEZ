import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PermissionCode, UserStatus, UserType } from '@thehomez/shared-types';
import * as authProvider from '../../../providers/AuthProvider.js';
import { NotificationsPage } from './NotificationsPage.js';
import { notificationsClient } from '../api/notifications-client.js';

function renderNotifications(permissions: PermissionCode[]) {
  vi.spyOn(authProvider, 'useAuth').mockReturnValue({
    status: 'signed-in',
    user: {
      id: 'staff-1',
      phone: '+919777000001',
      userType: UserType.STAFF,
      status: UserStatus.ACTIVE,
      roles: ['OPS_MANAGER'],
      permissions,
      email: 'ops@thehomez.in',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    signIn: vi.fn(),
    signOut: vi.fn(),
  });
  return render(
    <MemoryRouter>
      <NotificationsPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('NotificationsPage', () => {
  it('renders templates, channels governance notice (Decision #18), and delivery logs', async () => {
    vi.spyOn(notificationsClient, 'listTemplates').mockResolvedValue([
      {
        id: 't1',
        code: 'ORDER_PLACED_SMS',
        eventCode: 'ORDER_PLACED',
        name: 'Order Placed SMS',
        channel: 'SMS',
        body: 'Order {{orderNumber}} confirmed',
        variables: ['orderNumber'],
        isActive: true,
        version: 1,
        createdBy: 'staff-1',
        updatedBy: 'staff-1',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    vi.spyOn(notificationsClient, 'getChannels').mockResolvedValue([
      { channel: 'SMS', provider: 'MSG91', status: 'STUB', notes: 'Stub adapter' },
      { channel: 'EMAIL', provider: 'Brevo / SMTP', status: 'NOT_CONFIGURED', notes: 'Phase 2' },
      { channel: 'PUSH', provider: 'Firebase Cloud Messaging (FCM)', status: 'NOT_CONFIGURED', notes: 'Phase 2' },
    ]);
    vi.spyOn(notificationsClient, 'listLogs').mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 25,
      totalPages: 1,
    });

    renderNotifications([PermissionCode.SETTINGS_WRITE, PermissionCode.AUDIT_READ]);

    expect(await screen.findByText('ORDER_PLACED_SMS')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Template/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Channels & Governance/i }));
    expect(await screen.findByText(/Decision #18/i)).toBeInTheDocument();
    expect(screen.getByText('MSG91')).toBeInTheDocument();
  });

  it('hides Create Template for read-only AUDIT_READ staff and denies unauthorized staff', async () => {
    vi.spyOn(notificationsClient, 'listTemplates').mockResolvedValue([]);
    vi.spyOn(notificationsClient, 'getChannels').mockResolvedValue([]);
    vi.spyOn(notificationsClient, 'listLogs').mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 25,
      totalPages: 1,
    });

    renderNotifications([PermissionCode.AUDIT_READ]);
    await screen.findByText('Notifications Administration');
    expect(screen.queryByRole('button', { name: /Create Template/i })).not.toBeInTheDocument();

    cleanup();
    renderNotifications([PermissionCode.CATALOG_READ]);
    expect(screen.getByText('Permission required')).toBeInTheDocument();
  });
});
