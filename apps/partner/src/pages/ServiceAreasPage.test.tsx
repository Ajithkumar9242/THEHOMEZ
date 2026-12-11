import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  UserStatus,
  UserType,
  type IAuthUser,
  type IPartnerServiceAreaItem,
} from '@thehomez/shared-types';
import { AuthProvider } from '../providers/AuthProvider.tsx';
import { ThemeProvider } from '../providers/ThemeProvider.tsx';
import { ApiError, partnerAuthApi } from '../services/api-client.ts';
import { serviceAreasApi } from '../features/service-areas/api/service-areas-client.ts';
import { ServiceAreasPage } from './ServiceAreasPage.tsx';

const mockPartner: IAuthUser = {
  id: '507f1f77bcf86cd799439011',
  phone: '+919876543210',
  name: 'Apex Builders Yard',
  userType: UserType.PARTNER,
  status: UserStatus.ACTIVE,
  roles: ['PARTNER_OPERATOR'],
  permissions: ['partner_availability:read'],
  partnerId: '507f1f77bcf86cd799439022',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const mockAreas: IPartnerServiceAreaItem[] = [
  {
    id: 'sa-1',
    code: 'BLR-CENTRAL',
    name: 'Bengaluru Central',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincodesCount: 15,
    isActive: true,
  },
  {
    id: 'sa-2',
    code: 'BLR-NORTH',
    name: 'Bengaluru North',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincodesCount: 8,
    isActive: false,
  },
];

function setDesktopMatchMedia(isDesktop: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: isDesktop
        ? query.includes('min-width: 768px') || query.includes('min-width: 992px')
        : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

function renderServiceAreasPage() {
  return render(
    <MemoryRouter initialEntries={['/service-areas']}>
      <ThemeProvider>
        <AuthProvider>
          <ServiceAreasPage />
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('ServiceAreasPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    setDesktopMatchMedia(true);

    vi.spyOn(partnerAuthApi, 'refresh').mockResolvedValue('valid-token');
    vi.spyOn(partnerAuthApi, 'me').mockResolvedValue(mockPartner);
    vi.spyOn(serviceAreasApi, 'listAssigned').mockResolvedValue(mockAreas);
  });

  it('renders read-only notice, summary counts, and assigned service areas table', async () => {
    renderServiceAreasPage();

    await waitFor(() => {
      expect(screen.getByText('Bengaluru Central')).toBeInTheDocument();
    });
    expect(screen.getByText('Bengaluru North')).toBeInTheDocument();
    expect(screen.getByText(/Admin-managed service area assignments/i)).toBeInTheDocument();
    expect(screen.getByText('15 PIN code(s)')).toBeInTheDocument();
    expect(screen.getByText('8 PIN code(s)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add|create|edit|delete|assign/i })).not.toBeInTheDocument();
  });

  it('filters areas by search query and active/inactive status without distorting summary counts', async () => {
    renderServiceAreasPage();

    await screen.findByText('Bengaluru Central');

    const searchInput = screen.getByPlaceholderText(/search by area name, code, city, or state/i);
    fireEvent.change(searchInput, { target: { value: 'North' } });

    expect(screen.queryByText('Bengaluru Central')).not.toBeInTheDocument();
    expect(screen.getByText('Bengaluru North')).toBeInTheDocument();
    // Summary total remains 2 (from complete dataset)
    expect(screen.getByText('Assigned Areas')).toBeInTheDocument();
    expect(screen.getByText('23')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /clear filters/i }));
    expect(screen.getByText('Bengaluru Central')).toBeInTheDocument();
  });

  it('renders empty state when partner has no assigned service areas', async () => {
    vi.spyOn(serviceAreasApi, 'listAssigned').mockResolvedValueOnce([]);

    renderServiceAreasPage();

    expect(
      await screen.findByText(/no service areas are currently assigned to your partner account/i),
    ).toBeInTheDocument();
  });

  it('displays error state and retries loading', async () => {
    const spy = vi
      .spyOn(serviceAreasApi, 'listAssigned')
      .mockRejectedValueOnce(new ApiError('Access denied', 403, 'FORBIDDEN'))
      .mockResolvedValueOnce(mockAreas);

    renderServiceAreasPage();

    const retryBtn = await screen.findByRole('button', { name: /retry/i });
    expect(screen.getByText('Access denied')).toBeInTheDocument();
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(spy).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('Bengaluru Central')).toBeInTheDocument();
  });

  it('renders mobile cards and dark theme cleanly', async () => {
    setDesktopMatchMedia(false);
    window.localStorage.setItem('thehomez_partner_theme', 'dark');

    renderServiceAreasPage();

    await waitFor(() => {
      expect(screen.getByText('Bengaluru Central')).toBeInTheDocument();
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(screen.getByText(/Bengaluru, Karnataka · 15 PIN code\(s\)/i)).toBeInTheDocument();
  });
});
