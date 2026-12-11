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
import { availabilityApi } from '../features/availability/api/availability-client.ts';
import { serviceAreasApi } from '../features/service-areas/api/service-areas-client.ts';
import { ReportsPage } from './ReportsPage.tsx';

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
    code: 'BLR-EAST',
    name: 'Bengaluru East',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincodesCount: 10,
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

function renderReportsPage() {
  return render(
    <MemoryRouter initialEntries={['/reports']}>
      <ThemeProvider>
        <AuthProvider>
          <ReportsPage />
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('ReportsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    setDesktopMatchMedia(true);

    vi.spyOn(partnerAuthApi, 'refresh').mockResolvedValue('valid-token');
    vi.spyOn(partnerAuthApi, 'me').mockResolvedValue(mockPartner);
    vi.spyOn(availabilityApi, 'getCounts').mockResolvedValue({
      total: 10,
      available: 8,
      unavailable: 2,
    });
    vi.spyOn(serviceAreasApi, 'listAssigned').mockResolvedValue(mockAreas);
  });

  it('renders real availability and service-area coverage metrics without fabricated financial figures', async () => {
    renderReportsPage();

    await waitFor(() => {
      expect(screen.getByText('Bengaluru Central')).toBeInTheDocument();
    });

    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(screen.getByText('25')).toBeInTheDocument(); // 15 + 10 PIN codes
    expect(
      screen.getByText(/Order, sales, commission & settlement reports are pending/i),
    ).toBeInTheDocument();
  });

  it('filters service-area coverage table by search', async () => {
    renderReportsPage();
    await screen.findByText('Bengaluru Central');

    const filterInput = screen.getByPlaceholderText(/filter areas/i);
    fireEvent.change(filterInput, { target: { value: 'East' } });

    expect(screen.queryByText('Bengaluru Central')).not.toBeInTheDocument();
    expect(screen.getByText('Bengaluru East')).toBeInTheDocument();
  });

  it('displays error state and retries loading metrics', async () => {
    const countsSpy = vi
      .spyOn(availabilityApi, 'getCounts')
      .mockRejectedValueOnce(new ApiError('Backend unavailable', 503, 'UNAVAILABLE'))
      .mockResolvedValueOnce({ total: 4, available: 4, unavailable: 0 });

    renderReportsPage();

    const retryBtn = await screen.findByRole('button', { name: /retry/i });
    expect(screen.getByText(/Backend unavailable/i)).toBeInTheDocument();
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(countsSpy).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('100%')).toBeInTheDocument();
  });

  it('renders mobile cards and dark theme cleanly', async () => {
    setDesktopMatchMedia(false);
    window.localStorage.setItem('thehomez_partner_theme', 'dark');

    renderReportsPage();

    await waitFor(() => {
      expect(screen.getByText('Bengaluru Central')).toBeInTheDocument();
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
