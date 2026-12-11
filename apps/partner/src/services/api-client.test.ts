import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserStatus, UserType, type IAuthUser } from '@thehomez/shared-types';
import {
  ApiError,
  apiRequest,
  clearAccessToken,
  getAccessToken,
  partnerAuthApi,
  setUnauthorizedHandler,
} from './api-client.ts';

const mockPartnerUser: IAuthUser = {
  id: '507f1f77bcf86cd799439011',
  phone: '+919876543210',
  name: 'Apex Builders Yard',
  userType: UserType.PARTNER,
  status: UserStatus.ACTIVE,
  roles: ['PARTNER_OPERATOR'],
  permissions: ['partner_availability:read', 'partner_availability:write'],
  partnerId: '507f1f77bcf86cd799439022',
  createdAt: '2026-01-01T00:00:00.000Z',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Partner api-client', () => {
  beforeEach(() => {
    clearAccessToken();
    setUnauthorizedHandler(undefined);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearAccessToken();
    setUnauthorizedHandler(undefined);
  });

  it('requests OTP with UserType.PARTNER and cookie transport headers', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          cooldownSeconds: 30,
          expiresInSeconds: 300,
          message: 'OTP challenge dispatched successfully',
        },
      }),
    );

    const res = await partnerAuthApi.requestOtp('+919876543210');
    expect(res.cooldownSeconds).toBe(30);

    const firstCall = fetchSpy.mock.calls[0];
    expect(firstCall).toBeDefined();
    const [url, init] = firstCall!;
    expect(url).toBe('/api/v1/auth/otp/request');
    expect(init?.credentials).toBe('include');
    const hdrs = init?.headers as Headers;
    expect(hdrs.get('X-Auth-Transport')).toBe('cookie');
    expect(hdrs.get('X-Client-Type')).toBe('browser');
    expect(JSON.parse(String(init?.body))).toEqual({
      phone: '+919876543210',
      userType: UserType.PARTNER,
    });
  });

  it('verifies OTP, stores accessToken in memory, and returns user', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          tokens: {
            accessToken: 'partner-jwt-token',
            expiresIn: 900,
            tokenType: 'Bearer',
          },
          user: mockPartnerUser,
        },
      }),
    );

    const user = await partnerAuthApi.verifyOtp('+919876543210', '123456');
    expect(user.id).toBe(mockPartnerUser.id);
    expect(getAccessToken()).toBe('partner-jwt-token');
  });

  it('retries once after 401 by refreshing token via cookie endpoint', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            tokens: { accessToken: 'expired-token', expiresIn: 900, tokenType: 'Bearer' },
            user: mockPartnerUser,
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { success: false, error: { code: 'TOKEN_EXPIRED', message: 'Expired' } },
          401,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            tokens: { accessToken: 'fresh-token', expiresIn: 900, tokenType: 'Bearer' },
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { user: mockPartnerUser },
        }),
      );

    await partnerAuthApi.verifyOtp('+919876543210', '123456');
    const me = await apiRequest<{ user: IAuthUser }>('/auth/me');
    expect(me.user.partnerId).toBe(mockPartnerUser.partnerId);
    expect(getAccessToken()).toBe('fresh-token');
  });

  it('calls unauthorized handler when refresh fails on 401', async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({ success: false, error: { code: 'UNAUTHORIZED', message: 'No token' } }, 401),
    );

    await expect(apiRequest('/auth/me')).rejects.toThrow(ApiError);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});
