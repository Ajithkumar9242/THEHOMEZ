import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { UserStatus, UserType, type IAuthUser } from '@thehomez/shared-types';
import { AuthProvider } from '../providers/AuthProvider.tsx';
import { ThemeProvider } from '../providers/ThemeProvider.tsx';
import { partnerAuthApi } from '../services/api-client.ts';
import { SettingsPage } from './SettingsPage.tsx';

const mockPartner: IAuthUser = {
  id: '507f1f77bcf86cd799439011',
  phone: '+919876543210',
  name: 'Apex Builders Yard',
  userType: UserType.PARTNER,
  status: UserStatus.ACTIVE,
  roles: ['PARTNER_OPERATOR'],
  permissions: ['partner_availability:read'],
  partnerId: '507f1f77bcf86cd799439022',
  lastLoginAt: '2026-01-02T08:00:00.000Z',
  createdAt: '2026-01-01T00:00:00.000Z',
};

function renderSettings() {
  return render(
    <MemoryRouter initialEntries={['/settings']}>
      <ThemeProvider>
        <AuthProvider>
          <SettingsPage />
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    vi.spyOn(partnerAuthApi, 'refresh').mockResolvedValue('valid-token');
    vi.spyOn(partnerAuthApi, 'me').mockResolvedValue(mockPartner);
  });

  it('switches and persists theme in localStorage', async () => {
    renderSettings();

    await screen.findByText('Appearance');
    fireEvent.click(screen.getByText('Dark'));

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem('thehomez_partner_theme')).toBe('dark');
  });

  it('displays read-only account info and signs out of current device', async () => {
    const logoutSpy = vi
      .spyOn(partnerAuthApi, 'logout')
      .mockResolvedValueOnce({ message: 'Logged out' });

    renderSettings();

    await screen.findByText('Apex Builders Yard');
    expect(screen.getByText(/Admin-controlled account governance/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /sign out \(this device\)/i }));
    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('revokes all sessions via logout-all after confirmation', async () => {
    const logoutAllSpy = vi
      .spyOn(partnerAuthApi, 'logoutAll')
      .mockResolvedValueOnce({ message: 'Logged out from all devices' });

    renderSettings();

    await screen.findByText('Apex Builders Yard');
    fireEvent.click(screen.getByRole('button', { name: /sign out of all devices/i }));

    const confirmBtn = await screen.findByRole('button', { name: /sign out all/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(logoutAllSpy).toHaveBeenCalledTimes(1);
    });
  });
});
