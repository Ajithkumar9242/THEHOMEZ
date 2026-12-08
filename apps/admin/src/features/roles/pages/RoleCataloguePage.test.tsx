import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Grid } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PermissionCode, UserStatus, UserType, type IAuthUser } from '@thehomez/shared-types';
import { ApiError } from '../../../services/api-client.js';
import { useAuth } from '../../../providers/AuthProvider.js';
import { ProtectedRoute } from '../../../routes/ProtectedRoute.js';
import { AdminLayout } from '../../../layouts/AdminLayout.js';
import { roleClient, type IRoleCatalogueItem } from '../api/role-client.js';
import { RoleCataloguePage } from './RoleCataloguePage.js';

vi.mock('../../../providers/AuthProvider.js', () => ({ useAuth: vi.fn() }));
vi.mock('../api/role-client.js', () => ({ roleClient: { list: vi.fn() } }));

const authorizedStaff: IAuthUser = {
  id: 'staff-role-admin',
  phone: '+919999999999',
  userType: UserType.STAFF,
  status: UserStatus.ACTIVE,
  roles: ['OPS_MANAGER'],
  permissions: [PermissionCode.RBAC_MANAGE],
  createdAt: '2026-01-01T00:00:00.000Z',
};

const unauthorizedStaff: IAuthUser = {
  ...authorizedStaff,
  id: 'staff-without-rbac',
  roles: ['CATALOG_MANAGER'],
  permissions: [PermissionCode.CATALOG_READ],
};

const roles: IRoleCatalogueItem[] = [
  {
    code: 'OPS_MANAGER',
    name: 'Operations Manager',
    description: 'Operational access for staff.',
    userType: UserType.STAFF,
    isSystemManaged: false,
    permissions: [PermissionCode.ORDER_READ, PermissionCode.AUDIT_READ],
  },
];

function authContext(user: IAuthUser) {
  return { user, status: 'signed-in' as const, signIn: vi.fn(), signOut: vi.fn() };
}

function renderRoute(user: IAuthUser = authorizedStaff) {
  vi.mocked(useAuth).mockReturnValue(authContext(user));
  return render(
    <MemoryRouter initialEntries={['/settings/roles']}>
      <Routes>
        <Route element={<ProtectedRoute permission={PermissionCode.RBAC_MANAGE} />}>
          <Route path="/settings/roles" element={<RoleCataloguePage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('RoleCataloguePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Grid, 'useBreakpoint').mockReturnValue({
      md: true,
      xs: false,
      sm: true,
      lg: true,
      xl: true,
      xxl: true,
    });
    vi.mocked(roleClient.list).mockResolvedValue(roles);
  });

  afterEach(() => vi.restoreAllMocks());

  it('loads role names, descriptions, user type and assigned permission codes for authorized staff', async () => {
    renderRoute();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Role Catalogue' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Operations Manager')).toBeInTheDocument();
    expect(screen.getByText('Operational access for staff.')).toBeInTheDocument();
    expect(screen.getByText(PermissionCode.ORDER_READ)).toBeInTheDocument();
    expect(screen.getByText(PermissionCode.AUDIT_READ)).toBeInTheDocument();
    expect(screen.getByText('Read-Only Access Governance')).toBeInTheDocument();
    expect(screen.getByText('Read-Only')).toBeInTheDocument();
    expect(roleClient.list).toHaveBeenCalledTimes(1);
  });

  it('blocks unauthorized staff at the route and does not request role data', () => {
    renderRoute(unauthorizedStaff);

    expect(screen.getByText('Permission required')).toBeInTheDocument();
    expect(roleClient.list).not.toHaveBeenCalled();
  });

  it('shows a loading state while the role request is pending', () => {
    vi.mocked(roleClient.list).mockReturnValueOnce(
      new Promise<IRoleCatalogueItem[]>(() => undefined),
    );
    renderRoute();

    expect(screen.getByLabelText('Loading roles')).toHaveAttribute('aria-busy', 'true');
  });

  it('shows an empty state when the endpoint returns no roles', async () => {
    vi.mocked(roleClient.list).mockResolvedValueOnce([]);
    renderRoute();

    expect(await screen.findByText('No roles are available.')).toBeInTheDocument();
  });

  it('shows access denied when the server rejects role discovery', async () => {
    vi.mocked(roleClient.list).mockRejectedValueOnce(new ApiError('Forbidden', 403, 'FORBIDDEN'));
    renderRoute();

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(screen.getByText(/server requires RBAC_MANAGE/i)).toBeInTheDocument();
  });

  it('shows a retryable error without exposing API details when the request fails', async () => {
    vi.mocked(roleClient.list).mockRejectedValueOnce(
      new ApiError('Private backend configuration detail', 500, 'INTERNAL_ERROR'),
    );
    renderRoute();

    expect(await screen.findByText('Unable to load roles')).toBeInTheDocument();
    expect(screen.queryByText('Private backend configuration detail')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument();
  });

  it('renders permission codes as escaped text from the API', async () => {
    const unusualCode = '<script>not-executable</script>';
    vi.mocked(roleClient.list).mockResolvedValueOnce([
      { ...roles[0]!, permissions: [unusualCode] },
    ]);
    const { container } = renderRoute();

    expect(await screen.findByText(unusualCode)).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
  });

  it('shows Role Catalogue navigation only to staff with RBAC_MANAGE', () => {
    vi.mocked(useAuth).mockReturnValue(authContext(authorizedStaff));
    const { unmount } = render(
      <MemoryRouter>
        <AdminLayout>
          <div />
        </AdminLayout>
      </MemoryRouter>,
    );
    expect(screen.getByRole('menuitem', { name: /Role Catalogue/ })).toBeInTheDocument();
    unmount();

    vi.mocked(useAuth).mockReturnValue(authContext(unauthorizedStaff));
    render(
      <MemoryRouter>
        <AdminLayout>
          <div />
        </AdminLayout>
      </MemoryRouter>,
    );
    expect(screen.queryByRole('menuitem', { name: /Role Catalogue/ })).not.toBeInTheDocument();
  });
});
