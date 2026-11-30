import { beforeEach, describe, expect, it, vi } from 'vitest';
import { orderClient } from './order-client.js';
import * as apiClientModule from '../../../services/api-client.js';
import {
  ParentOrderStatus,
  PaymentStatus,
  FulfilmentStatus,
} from '@thehomez/shared-types';

vi.mock('../../../services/api-client.js', () => ({
  apiRequest: vi.fn(),
}));

describe('orderClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('listOrders', () => {
    it('calls GET /admin/orders with serialized query parameters', async () => {
      const mockResponse = {
        items: [],
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 0,
        hasNextPage: false,
        hasPrevPage: false,
      };
      vi.mocked(apiClientModule.apiRequest).mockResolvedValueOnce(mockResponse);

      const result = await orderClient.listOrders({
        page: 2,
        limit: 10,
        search: 'ORD-1234',
        orderStatus: ParentOrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        partnerId: '507f1f77bcf86cd799439011',
        sortBy: 'grandTotalPaise',
        sortOrder: 'desc',
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
      });

      expect(apiClientModule.apiRequest).toHaveBeenCalledWith(
        '/admin/orders?page=2&limit=10&search=ORD-1234&orderStatus=CONFIRMED&paymentStatus=PAID&partnerId=507f1f77bcf86cd799439011&sortBy=grandTotalPaise&sortOrder=desc&dateFrom=2026-01-01&dateTo=2026-01-31',
        expect.objectContaining({ method: 'GET' }),
      );
      expect(result).toEqual(mockResponse);
    });

    it('handles empty query parameters cleanly', async () => {
      vi.mocked(apiClientModule.apiRequest).mockResolvedValueOnce({
        items: [],
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 0,
        hasNextPage: false,
        hasPrevPage: false,
      });

      await orderClient.listOrders();
      expect(apiClientModule.apiRequest).toHaveBeenCalledWith(
        '/admin/orders',
        expect.objectContaining({ method: 'GET' }),
      );
    });
  });

  describe('getOrderById', () => {
    it('calls GET /admin/orders/:id with URL encoded identifier', async () => {
      const mockDetail = { id: 'order-123', orderNumber: 'ORD-123' };
      vi.mocked(apiClientModule.apiRequest).mockResolvedValueOnce(mockDetail);

      const result = await orderClient.getOrderById('order-123');
      expect(apiClientModule.apiRequest).toHaveBeenCalledWith(
        '/admin/orders/order-123',
        expect.objectContaining({ method: 'GET' }),
      );
      expect(result).toEqual(mockDetail);
    });
  });

  describe('cancelOrder', () => {
    it('calls POST /admin/orders/:id/cancel with reason body', async () => {
      const mockUpdated = { id: 'order-123', orderStatus: ParentOrderStatus.CANCELLED };
      vi.mocked(apiClientModule.apiRequest).mockResolvedValueOnce(mockUpdated);

      const result = await orderClient.cancelOrder('order-123', {
        reason: 'Customer requested immediate order cancellation',
      });

      expect(apiClientModule.apiRequest).toHaveBeenCalledWith(
        '/admin/orders/order-123/cancel',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ reason: 'Customer requested immediate order cancellation' }),
        }),
      );
      expect(result).toEqual(mockUpdated);
    });
  });

  describe('reassignPartner', () => {
    it('calls POST /admin/orders/fulfilment-units/:id/reassign with newPartnerId and reason', async () => {
      const mockUpdated = { id: 'order-123' };
      vi.mocked(apiClientModule.apiRequest).mockResolvedValueOnce(mockUpdated);

      const result = await orderClient.reassignPartner('unit-456', {
        newPartnerId: '507f1f77bcf86cd799439099',
        reason: 'Original partner out of stock; reassigning to hub partner',
      });

      expect(apiClientModule.apiRequest).toHaveBeenCalledWith(
        '/admin/orders/fulfilment-units/unit-456/reassign',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            newPartnerId: '507f1f77bcf86cd799439099',
            reason: 'Original partner out of stock; reassigning to hub partner',
          }),
        }),
      );
      expect(result).toEqual(mockUpdated);
    });
  });

  describe('updateFulfilmentStatus', () => {
    it('calls PATCH /admin/orders/fulfilment-units/:id/status with target status and reason', async () => {
      const mockUpdated = { id: 'order-123' };
      vi.mocked(apiClientModule.apiRequest).mockResolvedValueOnce(mockUpdated);

      const result = await orderClient.updateFulfilmentStatus('unit-456', {
        status: FulfilmentStatus.DISPATCHED,
        reason: 'Truck departed facility with dispatch seal #8832',
      });

      expect(apiClientModule.apiRequest).toHaveBeenCalledWith(
        '/admin/orders/fulfilment-units/unit-456/status',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({
            status: FulfilmentStatus.DISPATCHED,
            reason: 'Truck departed facility with dispatch seal #8832',
          }),
        }),
      );
      expect(result).toEqual(mockUpdated);
    });
  });
});
