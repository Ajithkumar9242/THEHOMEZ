/**
 * TheHomez Customer Order History & Tracking API Client (Read-Only)
 *
 * Interacts with backend Customer Order endpoints via AuthContext's `authorizedFetch`:
 * - GET /api/v1/customer/orders
 * - GET /api/v1/customer/orders/:orderNumber
 */

import type {
  IApiErrorDetail,
  IApiErrorResponse,
  IApiResponse,
  ICustomerOrderDetailDto,
  ICustomerOrderListResponseDto,
  ParentOrderStatus,
} from '@thehomez/shared-types';
import type { AuthorizedFetchFn } from './address-client.js';

export class OrderApiError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: IApiErrorDetail[];

  constructor(
    message: string,
    code = 'ORDER_API_ERROR',
    status = 500,
    details?: IApiErrorDetail[],
  ) {
    super(message);
    this.name = 'OrderApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface ListCustomerOrdersParams {
  page?: number;
  limit?: number;
  status?: ParentOrderStatus;
}

export interface OrderClientOptions {
  basePath?: string;
  fetchWithAuth: AuthorizedFetchFn;
}

export class OrderClient {
  private readonly basePath: string;
  private readonly fetchWithAuth: AuthorizedFetchFn;

  constructor(options: OrderClientOptions) {
    this.basePath = (options.basePath ?? '/customer/orders').replace(/\/+$/, '');
    this.fetchWithAuth = options.fetchWithAuth;
  }

  private async request<T>(path: string, signal?: AbortSignal): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchWithAuth(path, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        ...(signal ? { signal } : {}),
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
      throw new OrderApiError(
        'Unable to connect to TheHomez order service. Please check your internet connection and try again.',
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
      const errBody = payload as Partial<IApiErrorResponse> | null;
      const errInfo = errBody?.error;
      throw new OrderApiError(
        errInfo?.message || `Request failed with status ${response.status}`,
        errInfo?.code || (response.status === 401 ? 'SESSION_EXPIRED' : 'ORDER_API_ERROR'),
        response.status,
        errInfo?.details,
      );
    }

    const successBody = payload as IApiResponse<T> | null;
    if (!successBody || !successBody.success || successBody.data === undefined) {
      throw new OrderApiError(
        'Unexpected response received from order service.',
        'INVALID_RESPONSE',
        response.status,
      );
    }

    return successBody.data;
  }

  public async listOrders(
    params: ListCustomerOrdersParams = {},
    signal?: AbortSignal,
  ): Promise<ICustomerOrderListResponseDto> {
    const search = new URLSearchParams();
    if (params.page !== undefined) search.set('page', String(params.page));
    if (params.limit !== undefined) search.set('limit', String(params.limit));
    if (params.status) search.set('status', params.status);

    const qs = search.toString();
    const path = qs ? `${this.basePath}?${qs}` : this.basePath;
    return this.request<ICustomerOrderListResponseDto>(path, signal);
  }

  public async getOrderDetail(
    orderNumber: string,
    signal?: AbortSignal,
  ): Promise<ICustomerOrderDetailDto> {
    const encoded = encodeURIComponent(orderNumber.trim());
    return this.request<ICustomerOrderDetailDto>(`${this.basePath}/${encoded}`, signal);
  }
}
