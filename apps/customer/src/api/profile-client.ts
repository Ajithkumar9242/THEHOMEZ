/**
 * TheHomez Customer Profile API Client
 *
 * Interacts with backend Customer Profile endpoints via AuthContext's `authorizedFetch`:
 * - GET   /api/v1/customer/profile
 * - PATCH /api/v1/customer/profile
 */

import type {
  IApiErrorDetail,
  IApiErrorResponse,
  IApiResponse,
  ICustomerProfileDto,
  IUpdateCustomerProfileDto,
} from '@thehomez/shared-types';
import type { AuthorizedFetchFn } from './address-client.js';

export class ProfileApiError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: IApiErrorDetail[];

  constructor(
    message: string,
    code = 'PROFILE_API_ERROR',
    status = 500,
    details?: IApiErrorDetail[],
  ) {
    super(message);
    this.name = 'ProfileApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface ProfileClientOptions {
  basePath?: string;
  fetchWithAuth: AuthorizedFetchFn;
}

export class ProfileClient {
  private readonly basePath: string;
  private readonly fetchWithAuth: AuthorizedFetchFn;

  constructor(options: ProfileClientOptions) {
    this.basePath = (options.basePath ?? '/customer/profile').replace(/\/+$/, '');
    this.fetchWithAuth = options.fetchWithAuth;
  }

  private async request<T>(
    options: {
      method: 'GET' | 'PATCH';
      body?: unknown;
      signal?: AbortSignal;
    },
  ): Promise<T> {
    const hasBody = options.body !== undefined;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    };

    let response: Response;
    try {
      response = await this.fetchWithAuth(this.basePath, {
        method: options.method,
        headers,
        ...(hasBody ? { body: JSON.stringify(options.body) } : {}),
        ...(options.signal ? { signal: options.signal } : {}),
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
      throw new ProfileApiError(
        'Unable to connect to TheHomez profile service. Please check your internet connection and try again.',
        'NETWORK_ERROR',
        0,
      );
    }

    const contentType = response.headers?.get?.('content-type') || '';
    let payload: unknown = null;

    if (contentType.includes('application/json')) {
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      const errorPayload = payload as IApiErrorResponse | null;
      const errorCode = errorPayload?.error?.code || `HTTP_${response.status}`;
      const errorMessage =
        errorPayload?.error?.message ||
        (response.status === 401
          ? 'Your session has expired. Please sign in again.'
          : `Profile request failed with HTTP status ${response.status}`);
      const details = Array.isArray(errorPayload?.error?.details)
        ? errorPayload.error.details
        : undefined;

      throw new ProfileApiError(errorMessage, errorCode, response.status, details);
    }

    const envelope = payload as IApiResponse<T> | null;
    if (envelope && typeof envelope === 'object' && 'success' in envelope && envelope.success) {
      return envelope.data;
    }

    return payload as T;
  }

  public async getProfile(signal?: AbortSignal): Promise<ICustomerProfileDto> {
    return this.request<ICustomerProfileDto>({ method: 'GET', signal });
  }

  public async updateProfile(dto: IUpdateCustomerProfileDto): Promise<ICustomerProfileDto> {
    return this.request<ICustomerProfileDto>({ method: 'PATCH', body: dto });
  }
}
