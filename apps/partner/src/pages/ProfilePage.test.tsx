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
import { ProfilePage } from './ProfilePage.tsx';

const mockPartner: IAuthUser = {
  id: '507f1f77bcf86cd799439011',
  phone: '+919876543210',
  name: 'Apex Builders Yard',
  email: 'ops@apexyard.in',
  userType: UserType.PARTNER,
  status: UserStatus.ACTIVE,
  roles: ['PARTNER_OPERATOR'],
  permissions: ['partner_availability:read', 'partner_availability:write'],
  partnerId: '507f1f77bcf86cd799439022',
  lastLoginAt: '2026-01-02T08:00:00.000Z',
  createdAt: '2026-01-01T00:00:00.000Z',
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

function renderProfile() {
  return render(
    <MemoryRouter initialEntries={['/profile']}>
      <ThemeProvider>
        <AuthProvider>
          <ProfilePage />
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('ProfilePage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    vi.spyOn(partnerAuthApi, 'refresh').mockResolvedValue('valid-token');
    vi.spyOn(partnerAuthApi, 'me').mockResolvedValue(mockPartner);
    vi.spyOn(serviceAreasApi, 'listAssigned').mockResolvedValue([mockArea]);
  });

  it('renders read-only operator identity, assigned service areas, and Admin-managed notice', async () => {
    renderProfile();

    await waitFor(() => {
      expect(screen.getByText('Apex Builders Yard')).toBeInTheDocument();
    });
    expect(screen.getByText('ops@apexyard.in')).toBeInTheDocument();
    expect(screen.getByText('PARTNER_OPERATOR')).toBeInTheDocument();
    expect(screen.getByText('Bengaluru Central')).toBeInTheDocument();
    expect(screen.getByText(/Admin-managed business profile & KYC/i)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /save|edit|update|upload/i }),
    ).not.toBeInTheDocument();
  });

  it('handles API error and retries loading profile details', async () => {
    const areasSpy = vi
      .spyOn(serviceAreasApi, 'listAssigned')
      .mockRejectedValueOnce(new ApiError('Service areas unavailable', 503, 'UNAVAILABLE'))
      .mockResolvedValueOnce([mockArea]);

    renderProfile();

    const retryBtn = await screen.findByRole('button', { name: /retry/i });
    expect(screen.getByText(/Service areas unavailable/i)).toBeInTheDocument();
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(areasSpy).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('Bengaluru Central')).toBeInTheDocument();
  });

  it('supports dark theme', async () => {
    window.localStorage.setItem('thehomez_partner_theme', 'dark');
    renderProfile();

    await waitFor(() => {
      expect(screen.getByText('Apex Builders Yard')).toBeInTheDocument();
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
