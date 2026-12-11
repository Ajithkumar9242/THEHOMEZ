import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { UserStatus, UserType, type IAuthUser } from '@thehomez/shared-types';
import { AuthProvider, assertActivePartner, useAuth } from './AuthProvider.tsx';
import { partnerAuthApi } from '../services/api-client.ts';

const validPartner: IAuthUser = {
  id: '507f1f77bcf86cd799439011',
  phone: '+919876543210',
  name: 'Apex Yard',
  userType: UserType.PARTNER,
  status: UserStatus.ACTIVE,
  roles: ['PARTNER_OPERATOR'],
  permissions: ['partner_availability:read'],
  partnerId: '507f1f77bcf86cd799439022',
  createdAt: '2026-01-01T00:00:00.000Z',
};

function StatusProbe() {
  const { status, user } = useAuth();
  return (
    <div>
      <span data-testid="auth-status">{status}</span>
      <span data-testid="auth-phone">{user?.phone || 'none'}</span>
    </div>
  );
}

describe('AuthProvider & assertActivePartner', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects non-PARTNER, non-ACTIVE, or missing partnerId accounts', () => {
    expect(() =>
      assertActivePartner({ ...validPartner, userType: UserType.CUSTOMER }),
    ).toThrow(/Partner accounts/);

    expect(() =>
      assertActivePartner({ ...validPartner, status: UserStatus.SUSPENDED }),
    ).toThrow(/suspended/i);

    expect(() =>
      assertActivePartner({ ...validPartner, partnerId: undefined }),
    ).toThrow(/tenant context/i);

    expect(() => assertActivePartner(validPartner)).not.toThrow();
  });

  it('hydrates an active partner session on mount', async () => {
    vi.spyOn(partnerAuthApi, 'refresh').mockResolvedValueOnce('valid-token');
    vi.spyOn(partnerAuthApi, 'me').mockResolvedValueOnce(validPartner);

    render(
      <AuthProvider>
        <StatusProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('signed-in');
    });
    expect(screen.getByTestId('auth-phone')).toHaveTextContent('+919876543210');
  });

  it('transitions to signed-out when refresh returns null', async () => {
    vi.spyOn(partnerAuthApi, 'refresh').mockResolvedValueOnce(null);

    render(
      <AuthProvider>
        <StatusProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('signed-out');
    });
    expect(screen.getByTestId('auth-phone')).toHaveTextContent('none');
  });
});
