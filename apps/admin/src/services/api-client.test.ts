import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserStatus, UserType, type IAuthUser } from '@thehomez/shared-types';
import {
  apiRequest,
  authApi,
  clearAccessToken,
  setUnauthorizedHandler,
} from './api-client.js';

const staffUser: IAuthUser = {
  id: 'staff-1',
  phone: '+919999999999',
  email: 'admin@example.test',
  userType: UserType.STAFF,
  status: UserStatus.ACTIVE,
  roles: ['SUPER_ADMIN'],
  permissions: [],
  createdAt: '2026-01-01T00:00:00.000Z',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Admin api-client session stability & refresh deduplication', () => {
  beforeEach(() => {
    clearAccessToken();
    setUnauthorizedHandler(undefined);
  });

  afterEach(() => {
    clearAccessToken();
    setUnauthorizedHandler(undefined);
    vi.restoreAllMocks();
  });

  it('refreshes expired access token during recordActivity() and me() without logging out', async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    let currentToken = 'expired-token-1';
    let refreshCalls = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      const headers = new Headers(init?.headers);
      const authHeader = headers.get('Authorization');

      if (url.endsWith('/auth/admin/password')) {
        return jsonResponse({
          success: true,
          data: {
            user: staffUser,
            tokens: { accessToken: currentToken, expiresIn: 900, tokenType: 'Bearer' },
          },
        });
      }
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        currentToken = 'fresh-token-2';
        return jsonResponse({
          success: true,
          data: {
            tokens: { accessToken: currentToken, expiresIn: 900, tokenType: 'Bearer' },
          },
        });
      }
      if (url.endsWith('/auth/admin/activity')) {
        if (authHeader === 'Bearer expired-token-1') {
          return jsonResponse({ success: false, error: { code: 'TOKEN_EXPIRED', message: 'Expired' } }, 401);
        }
        return jsonResponse({ success: true, data: { active: true } });
      }
      if (url.endsWith('/auth/me')) {
        if (authHeader === 'Bearer fresh-token-2') {
          return jsonResponse({ success: true, data: { user: staffUser } });
        }
        return jsonResponse({ success: false, error: { code: 'TOKEN_EXPIRED', message: 'Expired' } }, 401);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    await authApi.loginWithPassword('admin@example.test', 'secret');
    await authApi.recordActivity();
    const me = await authApi.me();

    expect(refreshCalls).toBe(1);
    expect(me.email).toBe('admin@example.test');
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('deduplicates concurrent 401 responses into a single /auth/refresh call', async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    let refreshCalls = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      const headers = new Headers(init?.headers);
      const authHeader = headers.get('Authorization');

      if (url.endsWith('/auth/admin/password')) {
        return jsonResponse({
          success: true,
          data: {
            user: staffUser,
            tokens: { accessToken: 'stale-token', expiresIn: 900, tokenType: 'Bearer' },
          },
        });
      }
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return jsonResponse({
          success: true,
          data: {
            tokens: { accessToken: 'renewed-token', expiresIn: 900, tokenType: 'Bearer' },
          },
        });
      }
      if (url.includes('/admin/reports/overview')) {
        if (authHeader === 'Bearer renewed-token') {
          return jsonResponse({ success: true, data: { ok: true } });
        }
        return jsonResponse({ success: false, error: { code: 'TOKEN_EXPIRED', message: 'Expired' } }, 401);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    await authApi.loginWithPassword('admin@example.test', 'secret');

    const [r1, r2, r3] = await Promise.all([
      apiRequest<{ ok: boolean }>('/admin/reports/overview?dateRange=7d'),
      apiRequest<{ ok: boolean }>('/admin/reports/overview?dateRange=30d'),
      apiRequest<{ ok: boolean }>('/admin/reports/overview?dateRange=90d'),
    ]);

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(r3.ok).toBe(true);
    expect(refreshCalls).toBe(1);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('invokes onUnauthorized when refresh token session is expired or revoked', async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.endsWith('/auth/admin/password')) {
        return jsonResponse({
          success: true,
          data: {
            user: staffUser,
            tokens: { accessToken: 'stale-token', expiresIn: 900, tokenType: 'Bearer' },
          },
        });
      }
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(
          { success: false, error: { code: 'SESSION_REVOKED', message: 'Revoked' } },
          401,
        );
      }
      return jsonResponse({ success: false, error: { code: 'TOKEN_EXPIRED', message: 'Expired' } }, 401);
    });

    await authApi.loginWithPassword('admin@example.test', 'secret');
    await expect(apiRequest('/admin/settings/overview')).rejects.toThrow();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('synchronizes refreshed tokens and sign-out across tabs via BroadcastChannel', async () => {
    if (typeof BroadcastChannel === 'undefined') return;

    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    const peerTabChannel = new BroadcastChannel('thehomez_admin_auth');
    peerTabChannel.postMessage({ type: 'TOKEN_REFRESHED', accessToken: 'peer-tab-token-99' });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      return jsonResponse({ success: true, data: { ok: true } });
    });

    await new Promise((r) => setTimeout(r, 20));
    await apiRequest<{ ok: boolean }>('/admin/settings/overview');

    const sentHeaders = new Headers(fetchSpy.mock.calls[0]?.[1]?.headers);
    expect(sentHeaders.get('Authorization')).toBe('Bearer peer-tab-token-99');

    peerTabChannel.postMessage({ type: 'SIGNED_OUT' });
    await new Promise((r) => setTimeout(r, 20));
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    peerTabChannel.close();
  });
});
