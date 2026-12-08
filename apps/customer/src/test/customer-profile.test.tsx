// @vitest-environment jsdom
/**
 * Customer Profile & Account Management Frontend Tests (Phase 2.2)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App } from '../App.js';
import {
  UserStatus,
  UserType,
  type IAuthUser,
  type ICustomerProfileDto,
} from '@thehomez/shared-types';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeCustomerUser(overrides: Partial<IAuthUser> = {}): IAuthUser {
  return {
    id: 'cust-internal-id-hidden',
    userType: UserType.CUSTOMER,
    phone: '+919876543210',
    name: 'Arjun Builder',
    email: 'arjun@example.com',
    status: UserStatus.ACTIVE,
    roles: [],
    permissions: [],
    createdAt: '2026-04-01T00:00:00.000Z',
    lastLoginAt: '2026-11-12T04:00:00.000Z',
    ...overrides,
  };
}

function makeProfileDto(overrides: Partial<ICustomerProfileDto> = {}): ICustomerProfileDto {
  return {
    name: 'Arjun Builder',
    phone: '+919876543210',
    email: 'arjun@example.com',
    status: UserStatus.ACTIVE,
    customerSegment: 'B2C',
    lastLoginAt: '2026-11-12T04:00:00.000Z',
    createdAt: '2026-04-01T00:00:00.000Z',
    updatedAt: '2026-11-12T04:00:00.000Z',
    ...overrides,
  };
}

describe('Phase 2.2: Customer Profile & Account Management (Frontend)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/account');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated /account visitor to /login?redirect=%2Faccount', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url === '/api/v1/auth/refresh') {
        return jsonResponse(
          { success: false, error: { code: 'VALIDATION_ERROR', message: 'Cookie required' } },
          400,
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);
    expect(
      await screen.findByRole('heading', { name: /Sign in with mobile number/i }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
    expect(window.location.search).toBe('?redirect=%2Faccount');
  });

  it('displays customer-safe profile fields without internal IDs and supports edit, validation, cancel, and save', async () => {
    let currentUser = makeCustomerUser();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url === '/api/v1/auth/refresh') {
        return jsonResponse({
          success: true,
          data: { tokens: { accessToken: 'prof-jwt', expiresIn: 900, tokenType: 'Bearer' } },
        });
      }
      if (url === '/api/v1/auth/me') {
        return jsonResponse({ success: true, data: { user: currentUser } });
      }
      if (url === '/api/v1/customer/profile' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as { name?: string | null; email?: string | null };
        currentUser = makeCustomerUser({
          name: body.name ?? undefined,
          email: body.email ?? undefined,
        });
        return jsonResponse({
          success: true,
          data: makeProfileDto({
            name: body.name ?? null,
            email: body.email ?? null,
          }),
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);

    expect(await screen.findByRole('heading', { name: /Customer Profile/i })).toBeInTheDocument();
    expect(screen.getByText('Arjun Builder')).toBeInTheDocument();
    expect(screen.getByText('arjun@example.com')).toBeInTheDocument();
    expect(screen.getByText('+919876543210')).toBeInTheDocument();
    expect(screen.queryByText('cust-internal-id-hidden')).not.toBeInTheDocument();
    expect(screen.queryByText('Account ID')).not.toBeInTheDocument();

    // Open Edit Profile, test client-side email validation, then Cancel
    fireEvent.click(screen.getByRole('button', { name: /Edit Profile/i }));
    const nameInput = screen.getByLabelText(/Full Name/i);
    expect(nameInput).toHaveValue('Arjun Builder');
    const emailInput = screen.getByLabelText(/Email Address/i);
    fireEvent.change(emailInput, { target: { value: 'invalid-email' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    expect(await screen.findByText(/Please enter a valid email address/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(screen.queryByLabelText(/Full Name/i)).not.toBeInTheDocument();

    // Edit again and save valid updates
    fireEvent.click(screen.getByRole('button', { name: /Edit Profile/i }));
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Arjun Updated' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'arjun.updated@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    expect(await screen.findByText(/Your profile has been updated\./i)).toBeInTheDocument();
    expect(screen.getByText('Arjun Updated')).toBeInTheDocument();
    expect(screen.getByText('arjun.updated@example.com')).toBeInTheDocument();
  });

  it('handles duplicate email conflicts, API refresh failure with Retry, and 401 session expiry', async () => {
    let profileGetAttempts = 0;
    let sessionExpired = false;
    const user = makeCustomerUser();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url === '/api/v1/auth/refresh') {
        if (sessionExpired) {
          return jsonResponse(
            { success: false, error: { code: 'REFRESH_TOKEN_EXPIRED', message: 'Expired' } },
            401,
          );
        }
        return jsonResponse({
          success: true,
          data: { tokens: { accessToken: 'prof-jwt', expiresIn: 900, tokenType: 'Bearer' } },
        });
      }
      if (url === '/api/v1/auth/me') {
        return jsonResponse({ success: true, data: { user } });
      }
      if (url === '/api/v1/customer/profile' && (!init?.method || init.method === 'GET')) {
        profileGetAttempts += 1;
        if (profileGetAttempts === 1) {
          return jsonResponse(
            { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: 'Profile service down' } },
            500,
          );
        }
        return jsonResponse({ success: true, data: makeProfileDto({ name: 'Synced Name' }) });
      }
      if (url === '/api/v1/customer/profile' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as { email?: string | null };
        if (body.email === 'taken@example.com') {
          return jsonResponse(
            {
              success: false,
              error: {
                code: 'EMAIL_ALREADY_IN_USE',
                message: 'This email address is already associated with another account.',
              },
            },
            409,
          );
        }
        sessionExpired = true;
        return new Response(null, { status: 401 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);
    expect(await screen.findByRole('heading', { name: /Customer Profile/i })).toBeInTheDocument();

    // Refresh fails -> Retry button recovers
    fireEvent.click(screen.getByRole('button', { name: /Refresh Profile/i }));
    expect(await screen.findByText(/Profile service down/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Retry$/i }));
    expect(await screen.findByText(/Account profile synced with server\./i)).toBeInTheDocument();
    expect(screen.getByText('Synced Name')).toBeInTheDocument();

    // Duplicate email 409 error
    fireEvent.click(screen.getByRole('button', { name: /Edit Profile/i }));
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'taken@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    expect(
      await screen.findByText(/This email address is already associated with another account\./i),
    ).toBeInTheDocument();

    // Session expiry (401) redirects protected /account to /login?redirect=%2Faccount
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'new@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
    await waitFor(() => {
      expect(window.location.pathname).toBe('/login');
      expect(window.location.search).toBe('?redirect=%2Faccount');
    });
  });
});
