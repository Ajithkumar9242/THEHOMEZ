import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  UserStatus,
  UserType,
  type IAuthUser,
  type IPartnerProductDto,
  type IPartnerServiceAreaItem,
} from '@thehomez/shared-types';
import { AuthProvider } from '../providers/AuthProvider.tsx';
import { ThemeProvider } from '../providers/ThemeProvider.tsx';
import { partnerAuthApi } from '../services/api-client.ts';
import { availabilityApi } from '../features/availability/api/availability-client.ts';
import { serviceAreasApi } from '../features/service-areas/api/service-areas-client.ts';
import { DashboardPage } from './DashboardPage.tsx';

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

const mockRecentSku: IPartnerProductDto = {
  id: 'a1',
  partnerId: mockPartner.partnerId!,
  productId: 'p1',
  variantId: null,
  serviceAreaId: 'sa1',
  isAvailable: true,
  minLeadTimeHours: 4,
  version: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  product: {
    title: 'TMT Steel Bar 12mm',
    brand: 'Tata Tiscon',
    slug: 'tmt-12mm',
    sku: 'STL-TMT-12MM',
    hasVariants: false,
    images: [],
  },
  serviceArea: {
    code: 'BLR-CENTRAL',
    name: 'Bengaluru Central',
    city: 'Bengaluru',
    state: 'Karnataka',
  },
};

const mockArea: IPartnerServiceAreaItem = {
  id: 'sa1',
  code: 'BLR-CENTRAL',
  name: 'Bengaluru Central',
  city: 'Bengaluru',
  state: 'Karnataka',
  pincodesCount: 15,
  isActive: true,
};

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <ThemeProvider>
        <AuthProvider>
          <DashboardPage />
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(partnerAuthApi, 'refresh').mockResolvedValue('valid-token');
    vi.spyOn(partnerAuthApi, 'me').mockResolvedValue(mockPartner);
    vi.spyOn(availabilityApi, 'getCounts').mockResolvedValue({
      total: 12,
      available: 9,
      unavailable: 3,
    });
    vi.spyOn(availabilityApi, 'list').mockResolvedValue({
      success: true,
      data: [mockRecentSku],
      pagination: {
        page: 1,
        limit: 5,
        totalItems: 12,
        totalPages: 3,
        hasNextPage: true,
        hasPrevPage: false,
      },
    });
    vi.spyOn(serviceAreasApi, 'listAssigned').mockResolvedValue([mockArea]);
  });

  it('displays live availability counts, recent SKU links, and assigned service area summary', async () => {
    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText('TMT Steel Bar 12mm')).toBeInTheDocument();
    });

    expect(screen.getByText('Configured SKU Links')).toBeInTheDocument();
    expect(screen.getByText('In-Stock SKUs')).toBeInTheDocument();
    expect(screen.getByText('Out-of-Stock SKUs')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Bengaluru Central')).toBeInTheDocument();
    expect(screen.getByText(/15 PIN code\(s\) covered/i)).toBeInTheDocument();
    expect(screen.getByText(/Partner Orders API pending approval/i)).toBeInTheDocument();
  });

  it('renders empty states when no SKUs or service areas exist', async () => {
    vi.spyOn(availabilityApi, 'getCounts').mockResolvedValueOnce({
      total: 0,
      available: 0,
      unavailable: 0,
    });
    vi.spyOn(availabilityApi, 'list').mockResolvedValueOnce({
      success: true,
      data: [],
      pagination: {
        page: 1,
        limit: 5,
        totalItems: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    });
    vi.spyOn(serviceAreasApi, 'listAssigned').mockResolvedValueOnce([]);

    renderDashboard();

    expect(
      await screen.findByText(/no product availability links configured yet/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/no service areas assigned to this partner account/i),
    ).toBeInTheDocument();
  });
});
