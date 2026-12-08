import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PermissionCode, UserStatus, UserType } from '@thehomez/shared-types';
import * as authProvider from '../../../providers/AuthProvider.js';
import { PlatformSettingsPage } from './PlatformSettingsPage.js';
import { AuditLogsPage } from './AuditLogsPage.js';
import { settingsClient } from '../api/settings-client.js';

function renderWithAuth(
  ui: React.ReactElement,
  permissions: PermissionCode[],
  initialEntry = '/settings',
) {
  vi.spyOn(authProvider, 'useAuth').mockReturnValue({
    status: 'signed-in',
    user: {
      id: 'staff-1',
      phone: '+919666000001',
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
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/settings" element={ui} />
        <Route path="/settings/audit-logs" element={ui} />
        <Route path="/settings/roles" element={<div>Roles Route</div>} />
        <Route path="/service-areas" element={<div>Service Areas Route</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('PlatformSettingsPage & AuditLogsPage', () => {
  it('renders approved runtime invariants and blocked decisions on PlatformSettingsPage', async () => {
    vi.spyOn(settingsClient, 'getOverview').mockResolvedValue({
      runtime: {
        environment: 'development',
        schedulingTimezone: 'Asia/Kolkata',
        maxQuantityPrecision: 3,
        otpProvider: 'mock',
        storageProvider: 'local',
        rateLimitWindowMs: 900000,
        rateLimitMaxRequests: 100,
      },
      pendingDecisions: [
        {
          decisionId: 9,
          title: 'Tax / GST Treatment & Invoicing Model',
          status: 'TBD',
          owner: 'Finance & Tax Advisors',
          blockedScope: 'Platform GST slabs',
        },
      ],
    });

    renderWithAuth(<PlatformSettingsPage />, [
      PermissionCode.SETTINGS_WRITE,
      PermissionCode.AUDIT_READ,
    ]);

    expect(await screen.findByText('Asia/Kolkata')).toBeInTheDocument();
    expect(screen.getByText('Tax / GST Treatment & Invoicing Model')).toBeInTheDocument();
    expect(screen.getByText('Centralized Audit Trail')).toBeInTheDocument();
  });

  it('denies PlatformSettingsPage without settings/audit/rbac permissions', () => {
    renderWithAuth(<PlatformSettingsPage />, [PermissionCode.CATALOG_READ]);
    expect(screen.getByText('Permission required')).toBeInTheDocument();
  });

  it('renders searchable audit logs and inspects field changes on AuditLogsPage', async () => {
    const spy = vi.spyOn(settingsClient, 'listAuditLogs').mockResolvedValue({
      items: [
        {
          id: 'log-1',
          timestamp: '2026-11-15T12:00:00.000Z',
          action: 'PRODUCT_SCHEDULED_PUBLICATION_COMPLETED',
          actor: { id: 'product-scheduler', type: 'SYSTEM' },
          target: { entityType: 'PRODUCT', entityId: 'prod-1', label: 'OPC 53 Cement' },
          changes: [{ field: 'status', oldValue: 'DRAFT', newValue: 'ACTIVE' }],
          createdAt: '2026-11-15T12:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      limit: 25,
      totalPages: 1,
    });

    renderWithAuth(
      <AuditLogsPage />,
      [PermissionCode.AUDIT_READ],
      '/settings/audit-logs',
    );

    expect(await screen.findByText('PRODUCT_SCHEDULED_PUBLICATION_COMPLETED')).toBeInTheDocument();
    expect(screen.getByText('OPC 53 Cement')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search audit logs'), {
      target: { value: 'cement' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Apply Filters/i }));

    await waitFor(() =>
      expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'cement', page: 1 })),
    );
  });

  it('denies AuditLogsPage without AUDIT_READ permission', () => {
    renderWithAuth(
      <AuditLogsPage />,
      [PermissionCode.SETTINGS_WRITE],
      '/settings/audit-logs',
    );
    expect(screen.getByText('Permission required')).toBeInTheDocument();
  });
});
