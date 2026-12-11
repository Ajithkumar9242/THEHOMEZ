import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { UserStatus, UserType, type IAuthUser } from '@thehomez/shared-types';
import { AuthProvider } from '../providers/AuthProvider.tsx';
import { ThemeProvider } from '../providers/ThemeProvider.tsx';
import { partnerAuthApi } from '../services/api-client.ts';
import { SignInPage } from './SignInPage.tsx';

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

function renderSignIn() {
  return render(
    <MemoryRouter initialEntries={['/sign-in']}>
      <ThemeProvider>
        <AuthProvider>
          <SignInPage />
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('SignInPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(partnerAuthApi, 'refresh').mockResolvedValue(null);
  });

  it('renders OTP sign-in without public registration or onboarding links', async () => {
    renderSignIn();

    await waitFor(() => {
      expect(screen.getByText('TheHomez Partner')).toBeInTheDocument();
    });
    expect(screen.getByText(/provisioned by TheHomez Operations/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /register|sign up/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/create account|sign up/i)).not.toBeInTheDocument();
  });

  it('completes 2-step Phone OTP flow', async () => {
    const requestOtpSpy = vi.spyOn(partnerAuthApi, 'requestOtp').mockResolvedValueOnce({
      cooldownSeconds: 30,
      expiresInSeconds: 300,
      message: 'OTP sent',
    });
    const verifyOtpSpy = vi
      .spyOn(partnerAuthApi, 'verifyOtp')
      .mockResolvedValueOnce(validPartner);
    vi.spyOn(partnerAuthApi, 'me').mockResolvedValueOnce(validPartner);

    renderSignIn();

    const phoneInput = await screen.findByPlaceholderText(/9876543210/i);
    fireEvent.change(phoneInput, { target: { value: '+919876543210' } });
    fireEvent.click(screen.getByRole('button', { name: /send verification code/i }));

    await waitFor(() => {
      expect(requestOtpSpy).toHaveBeenCalledWith('+919876543210');
    });

    const otpInput = await screen.findByPlaceholderText(/enter 6-digit otp/i);
    fireEvent.change(otpInput, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: /verify & sign in/i }));

    await waitFor(() => {
      expect(verifyOtpSpy).toHaveBeenCalledWith('+919876543210', '123456');
    });
  });
});
