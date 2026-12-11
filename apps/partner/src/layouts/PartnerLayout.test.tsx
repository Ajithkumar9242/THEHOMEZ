import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { UserStatus, UserType, type IAuthUser } from '@thehomez/shared-types';
import { AuthProvider } from '../providers/AuthProvider.tsx';
import { ThemeProvider } from '../providers/ThemeProvider.tsx';
import { AppRoutes } from '../routes/AppRouter.tsx';
import { partnerAuthApi } from '../services/api-client.ts';
import { availabilityApi } from '../features/availability/api/availability-client.ts';
import { serviceAreasApi } from '../features/service-areas/api/service-areas-client.ts';

const validPartner: IAuthUser = {
  id: '507f1f77bcf86cd799439011',
  phone: '+919876543210',
  name: 'Apex Builders Yard',
  email: 'ops@apexyard.in',
  userType: UserType.PARTNER,
  status: UserStatus.ACTIVE,
  roles: ['PARTNER_OPERATOR'],
  permissions: ['partner_availability:read', 'partner_availability:write'],
  partnerId: '507f1f77bcf86cd799439022',
  createdAt: '2026-01-01T00:00:00.000Z',
};

function renderApp(initialEntries = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <ThemeProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('PartnerLayout, Navigation & Pages', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: query.includes('min-width: 768px') || query.includes('min-width: 992px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }),
    });
    vi.spyOn(partnerAuthApi, 'refresh').mockResolvedValue('valid-token');
    vi.spyOn(partnerAuthApi, 'me').mockResolvedValue(validPartner);
    vi.spyOn(availabilityApi, 'getCounts').mockResolvedValue({
      total: 14,
      available: 10,
      unavailable: 4,
    });
    vi.spyOn(availabilityApi, 'list').mockResolvedValue({
      success: true,
      data: [],
      pagination: {
        page: 1,
        limit: 5,
        totalItems: 14,
        totalPages: 3,
        hasNextPage: true,
        hasPrevPage: false,
      },
    });
    vi.spyOn(serviceAreasApi, 'listAssigned').mockResolvedValue([]);
  });

  it('renders all 7 sidebar navigation items and live + placeholder KPIs on Dashboard', async () => {
    renderApp(['/']);

    await waitFor(() => {
      expect(screen.getByText('Partner Operations Dashboard')).toBeInTheDocument();
    });

    for (const label of [
      'Dashboard',
      'Orders',
      'Product Availability',
      'Service Areas',
      'Notifications',
      'Reports',
      'Profile',
    ]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }

    expect(await screen.findByText('Configured SKU Links')).toBeInTheDocument();
    expect(screen.getAllByText('Assigned Service Areas').length).toBeGreaterThan(0);
    expect(screen.getByText(/Placeholder — Partner Orders API pending/i)).toBeInTheDocument();
  });

  it('toggles light and dark theme mode', async () => {
    renderApp(['/']);

    const toggleBtn = await screen.findByRole('button', { name: /switch to dark theme/i });
    fireEvent.click(toggleBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(screen.getByRole('button', { name: /switch to light theme/i })).toBeInTheDocument();
  });

  it('renders Coming soon state for deferred modules and Profile page for /profile', async () => {
    renderApp(['/orders']);

    await waitFor(() => {
      expect(screen.getByText('Orders & Fulfilment')).toBeInTheDocument();
    });
    expect(screen.getByText('Coming soon')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Profile'));
    await waitFor(() => {
      expect(screen.getByText('Partner Profile & Account')).toBeInTheDocument();
    });
    expect(screen.getByText('ops@apexyard.in')).toBeInTheDocument();
  });

  it('opens mobile navigation drawer on small viewports', async () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }),
    });

    renderApp(['/']);
    const menuBtn = await screen.findByRole('button', { name: /open navigation menu/i });
    fireEvent.click(menuBtn);

    const closeBtn = await screen.findByRole('button', { name: /close navigation menu/i });
    expect(closeBtn).toBeInTheDocument();

    fireEvent.keyDown(closeBtn, { key: 'Escape', code: 'Escape', keyCode: 27 });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /close navigation menu/i })).not.toBeInTheDocument();
    });
  });

  it('shows error state and retries loading Dashboard metrics', async () => {
    const countsSpy = vi
      .spyOn(availabilityApi, 'getCounts')
      .mockRejectedValueOnce(new Error('Temporary failure'))
      .mockResolvedValueOnce({
        total: 7,
        available: 5,
        unavailable: 2,
      });

    renderApp(['/']);

    const retryBtn = await screen.findByRole('button', { name: /retry/i });
    expect(screen.getByText(/Some live summary metrics could not be loaded/i)).toBeInTheDocument();
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(countsSpy).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.queryByText(/Some live summary metrics could not be loaded/i)).not.toBeInTheDocument();
    });
  });
});
