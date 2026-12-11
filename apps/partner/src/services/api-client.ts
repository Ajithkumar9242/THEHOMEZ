import {
  UserType,
  type IApiErrorResponse,
  type IApiResponse,
  type IAuthResponse,
  type IAuthUser,
  type ILogoutResponse,
  type IOtpRequestResponse,
  type IPartnerProductDto,
  type IRefreshTokenResponse,
  type IPartnerServiceAreaItem,
} from '@thehomez/shared-types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface IPaginatedApiResponse<T> {
  success: true;
  data: T[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

let accessToken: string | null = null;
let refreshTask: Promise<string | null> | null = null;
let onUnauthorized: (() => void) | undefined;

const AUTH_CHANNEL_NAME = 'thehomez_partner_auth';
const REFRESH_LOCK_NAME = 'thehomez_partner_auth_refresh';

type AuthBroadcastMessage =
  | { type: 'TOKEN_REFRESHED'; accessToken: string }
  | { type: 'SIGNED_OUT' };

const authChannel: BroadcastChannel | null =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(AUTH_CHANNEL_NAME) : null;

if (authChannel) {
  authChannel.onmessage = (event: MessageEvent<AuthBroadcastMessage>) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'TOKEN_REFRESHED' && typeof msg.accessToken === 'string') {
      accessToken = msg.accessToken;
    } else if (msg.type === 'SIGNED_OUT') {
      accessToken = null;
      onUnauthorized?.();
    }
  };
}

function broadcastAuth(message: AuthBroadcastMessage): void {
  try {
    authChannel?.postMessage(message);
  } catch {
    // Ignore closed-channel errors in tests or teardown
  }
}

async function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(REFRESH_LOCK_NAME, fn);
  }
  return fn();
}

export function setUnauthorizedHandler(handler?: () => void): void {
  onUnauthorized = handler;
}

export function clearAccessToken(): void {
  accessToken = null;
}

export function getAccessToken(): string | null {
  return accessToken;
}

function isFormData(body: unknown): boolean {
  return typeof FormData !== 'undefined' && body instanceof FormData;
}

function buildHeaders(body?: unknown, token = accessToken): Headers {
  const result = new Headers({
    Accept: 'application/json',
    'X-Auth-Transport': 'cookie',
    'X-Client-Type': 'browser',
  });
  if (body !== undefined && !isFormData(body)) {
    result.set('Content-Type', 'application/json');
  }
  if (token) {
    result.set('Authorization', `Bearer ${token}`);
  }
  return result;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  token = accessToken,
  options: { skipUnauthorizedHandler?: boolean } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      credentials: 'include',
      headers: buildHeaders(init.body, token),
    });
  } catch {
    if (init.signal?.aborted) throw new DOMException('The request was aborted.', 'AbortError');
    throw new ApiError(
      'Unable to reach the API. Check that the backend is running.',
      0,
      'NETWORK_ERROR',
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const payload: unknown = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null;

  if (!response.ok) {
    const detail = payload as IApiErrorResponse | null;
    const error = new ApiError(
      detail?.error?.message || `Request failed (${response.status}).`,
      response.status,
      detail?.error?.code || `HTTP_${response.status}`,
    );
    if (response.status === 401 && !options.skipUnauthorizedHandler) {
      onUnauthorized?.();
    }
    throw error;
  }

  const envelope = payload as IApiResponse<T> | null;
  if (envelope && typeof envelope === 'object' && 'success' in envelope && envelope.success) {
    return envelope.data;
  }
  return payload as T;
}

export const partnerAuthApi = {
  async requestOtp(phone: string): Promise<IOtpRequestResponse> {
    return await request<IOtpRequestResponse>(
      '/auth/otp/request',
      {
        method: 'POST',
        body: JSON.stringify({ phone, userType: UserType.PARTNER }),
      },
      null,
      { skipUnauthorizedHandler: true },
    );
  },

  async verifyOtp(phone: string, otp: string): Promise<IAuthUser> {
    const response = await request<IAuthResponse>(
      '/auth/otp/verify',
      {
        method: 'POST',
        body: JSON.stringify({ phone, otp, userType: UserType.PARTNER }),
      },
      null,
      { skipUnauthorizedHandler: true },
    );
    if (!response?.tokens?.accessToken) {
      throw new ApiError('Invalid authentication response.', 500, 'INVALID_AUTH_RESPONSE');
    }
    accessToken = response.tokens.accessToken;
    broadcastAuth({ type: 'TOKEN_REFRESHED', accessToken });
    return response.user;
  },

  async refresh(expectedToken?: string): Promise<string | null> {
    if (expectedToken && accessToken && accessToken !== expectedToken) {
      return accessToken;
    }
    if (refreshTask) return refreshTask;
    refreshTask = withRefreshLock(async () => {
      if (expectedToken && accessToken && accessToken !== expectedToken) {
        return accessToken;
      }
      try {
        const data = await request<IRefreshTokenResponse>(
          '/auth/refresh',
          {
            method: 'POST',
            body: JSON.stringify({}),
          },
          null,
          { skipUnauthorizedHandler: true },
        );
        accessToken = data?.tokens?.accessToken || null;
        if (accessToken) {
          broadcastAuth({ type: 'TOKEN_REFRESHED', accessToken });
        }
        return accessToken;
      } catch {
        accessToken = null;
        return null;
      }
    }).finally(() => {
      refreshTask = null;
    });
    return refreshTask;
  },

  async me(): Promise<IAuthUser> {
    const data = await apiRequest<{ user: IAuthUser }>('/auth/me');
    return data.user;
  },

  async logout(): Promise<ILogoutResponse> {
    const token = accessToken;
    accessToken = null;
    broadcastAuth({ type: 'SIGNED_OUT' });
    const init = {
      method: 'POST',
      body: JSON.stringify({}),
    } as const;
    try {
      return await request('/auth/logout', init, token, { skipUnauthorizedHandler: true });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && token) {
        return request('/auth/logout', init, null, { skipUnauthorizedHandler: true });
      }
      throw error;
    }
  },

  async logoutAll(): Promise<ILogoutResponse> {
    const res = await apiRequest<ILogoutResponse>('/auth/logout-all', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    accessToken = null;
    broadcastAuth({ type: 'SIGNED_OUT' });
    return res;
  },
};

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const execute = (token: string | null) =>
    fetch(`${API_BASE}${path}`, {
      ...init,
      credentials: 'include',
      headers: buildHeaders(init.body, token),
    });

  const tokenUsed = accessToken;
  let response: Response;
  try {
    response = await execute(tokenUsed);
  } catch {
    if (init.signal?.aborted) throw new DOMException('The request was aborted.', 'AbortError');
    throw new ApiError(
      'Unable to reach the API. Check that the backend is running.',
      0,
      'NETWORK_ERROR',
    );
  }

  if (response.status === 401 && tokenUsed) {
    const refreshed = await partnerAuthApi.refresh(tokenUsed);
    if (refreshed) {
      try {
        response = await execute(refreshed);
      } catch {
        if (init.signal?.aborted) throw new DOMException('The request was aborted.', 'AbortError');
        throw new ApiError(
          'Unable to reach the API. Check that the backend is running.',
          0,
          'NETWORK_ERROR',
        );
      }
    }
  }

  if (response.status === 401) {
    onUnauthorized?.();
  }

  return response;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, init);
  const contentType = response.headers.get('content-type') || '';
  const payload: unknown = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null;

  if (!response.ok) {
    const detail = payload as IApiErrorResponse | null;
    throw new ApiError(
      detail?.error?.message || `Request failed (${response.status}).`,
      response.status,
      detail?.error?.code || `HTTP_${response.status}`,
    );
  }

  const envelope = payload as IApiResponse<T> | null;
  if (envelope && typeof envelope === 'object' && 'success' in envelope && envelope.success) {
    return envelope.data;
  }
  return payload as T;
}

export async function apiPaginatedRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<IPaginatedApiResponse<T>> {
  const response = await apiFetch(path, init);
  const contentType = response.headers.get('content-type') || '';
  const payload: unknown = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null;

  if (!response.ok) {
    const detail = payload as IApiErrorResponse | null;
    throw new ApiError(
      detail?.error?.message || `Request failed (${response.status}).`,
      response.status,
      detail?.error?.code || `HTTP_${response.status}`,
    );
  }

  return payload as IPaginatedApiResponse<T>;
}

/**
 * Read-only wrappers for existing Partner endpoints used for Dashboard summary & context.
 */
export const partnerOverviewApi = {
  async getAvailabilitySummary(signal?: AbortSignal): Promise<IPaginatedApiResponse<IPartnerProductDto>> {
    return apiPaginatedRequest<IPartnerProductDto>('/partner/availability?page=1&limit=1', { signal });
  },

  async getAssignedServiceAreas(
    partnerId: string,
    signal?: AbortSignal,
  ): Promise<IPartnerServiceAreaItem[]> {
    return apiRequest<IPartnerServiceAreaItem[]>(
      `/partners/${encodeURIComponent(partnerId)}/service-areas`,
      {
        signal,
      },
    );
  },
};
