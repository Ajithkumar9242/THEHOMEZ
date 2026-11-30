import type {
  IAdminOrderDetailDto,
  IAdminOrderListResponseDto,
  IAdminOrderQuery,
  ICancelOrderDto,
  IReassignPartnerDto,
  IUpdateFulfilmentStatusDto,
} from '@thehomez/shared-types';
import { apiRequest } from '../../../services/api-client.js';

export interface OrderRequestOptions {
  signal?: AbortSignal;
}

export type OrderListQuery = IAdminOrderQuery & OrderRequestOptions;

export const orderClient = {
  /**
   * API 1: List orders with pagination, multi-field search, status filters, partner filter, and date ranges.
   * GET /api/v1/admin/orders
   */
  async listOrders(
    query: OrderListQuery = {},
    options: OrderRequestOptions = {},
  ): Promise<IAdminOrderListResponseDto> {
    const params = new URLSearchParams();
    if (query.page !== undefined && query.page !== null) params.set('page', String(query.page));
    if (query.limit !== undefined && query.limit !== null) params.set('limit', String(query.limit));
    if (query.search?.trim()) params.set('search', query.search.trim());
    if (query.orderStatus) params.set('orderStatus', query.orderStatus);
    if (query.paymentStatus) params.set('paymentStatus', query.paymentStatus);
    if (query.partnerId?.trim()) params.set('partnerId', query.partnerId.trim());
    if (query.sortBy) params.set('sortBy', query.sortBy);
    if (query.sortOrder) params.set('sortOrder', query.sortOrder);
    if (query.dateFrom) params.set('dateFrom', query.dateFrom);
    if (query.dateTo) params.set('dateTo', query.dateTo);

    const suffix = params.size ? `?${params.toString()}` : '';
    const signal = options.signal ?? query.signal;

    return apiRequest<IAdminOrderListResponseDto>(`/admin/orders${suffix}`, {
      method: 'GET',
      signal,
    });
  },

  /**
   * API 2: Fetch full order details including customer, delivery site, financial breakdown,
   * line items, fulfilment units, status histories, and audit trail.
   * GET /api/v1/admin/orders/:id
   */
  async getOrderById(
    id: string,
    options: OrderRequestOptions = {},
  ): Promise<IAdminOrderDetailDto> {
    return apiRequest<IAdminOrderDetailDto>(`/admin/orders/${encodeURIComponent(id)}`, {
      method: 'GET',
      signal: options.signal,
    });
  },

  /**
   * API 3: Administrative cancellation of parent order with cascading unit cancellation
   * and refund pending flag for paid orders.
   * POST /api/v1/admin/orders/:id/cancel
   */
  async cancelOrder(
    id: string,
    dto: ICancelOrderDto,
    options: OrderRequestOptions = {},
  ): Promise<IAdminOrderDetailDto> {
    return apiRequest<IAdminOrderDetailDto>(`/admin/orders/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
      body: JSON.stringify(dto),
      signal: options.signal,
    });
  },

  /**
   * API 4: Administrative reassignment of a fulfilment unit to an eligible partner.
   * POST /api/v1/admin/orders/fulfilment-units/:id/reassign
   */
  async reassignPartner(
    fulfilmentUnitId: string,
    dto: IReassignPartnerDto,
    options: OrderRequestOptions = {},
  ): Promise<IAdminOrderDetailDto> {
    return apiRequest<IAdminOrderDetailDto>(
      `/admin/orders/fulfilment-units/${encodeURIComponent(fulfilmentUnitId)}/reassign`,
      {
        method: 'POST',
        body: JSON.stringify(dto),
        signal: options.signal,
      },
    );
  },

  /**
   * API 5: Administrative transition of fulfilment status with auto-progression of parent order.
   * PATCH /api/v1/admin/orders/fulfilment-units/:id/status
   */
  async updateFulfilmentStatus(
    fulfilmentUnitId: string,
    dto: IUpdateFulfilmentStatusDto,
    options: OrderRequestOptions = {},
  ): Promise<IAdminOrderDetailDto> {
    return apiRequest<IAdminOrderDetailDto>(
      `/admin/orders/fulfilment-units/${encodeURIComponent(fulfilmentUnitId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify(dto),
        signal: options.signal,
      },
    );
  },
};
