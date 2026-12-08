import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  DeliveryMode,
  FulfilmentStatus,
  ParentOrderStatus,
  PaymentStatus,
  UserStatus,
  UserType,
  type IAuthUser,
  type ICustomerOrderDetailDto,
  type ICustomerOrderListResponseDto,
} from '@thehomez/shared-types';
import { App } from '../App.js';

const mockUser: IAuthUser = {
  id: 'cust-order-test-1',
  phone: '+919876543210',
  email: 'builder@example.com',
  name: 'Arjun Builder',
  userType: UserType.CUSTOMER,
  status: UserStatus.ACTIVE,
  roles: [],
  permissions: [],
  lastLoginAt: '2026-12-01T10:00:00.000Z',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const mockOrderDetail: ICustomerOrderDetailDto = {
  orderNumber: 'THZ-2026-1001',
  orderStatus: ParentOrderStatus.PARTIALLY_FULFILLED,
  paymentStatus: PaymentStatus.PAID,
  paymentMethod: 'ONLINE',
  currency: 'INR',
  itemCount: 2,
  fulfilmentUnitCount: 2,
  fulfilmentStatuses: [FulfilmentStatus.DELIVERED, FulfilmentStatus.DISPATCHED],
  materialSubtotalPaise: 2850000,
  deliveryFeePaise: 150000,
  taxTotalPaise: 579500,
  grandTotalPaise: 3579500,
  deliveryCity: 'Hyderabad',
  deliveryPincode: '500032',
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-02T08:00:00.000Z',
  customerSegment: 'B2C',
  deliveryAddress: {
    label: 'Site Alpha',
    recipientName: 'Ramesh Site Supervisor',
    phone: '+919888811111',
    streetAddress: 'Plot 14, Financial District',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500032',
    heavyVehicleAccessInstructions: '12-wheeler entry allowed after 8 AM',
  },
  serviceArea: {
    name: 'Hyderabad West Hub',
    city: 'Hyderabad',
    state: 'Telangana',
  },
  items: [
    {
      sku: 'CEM-OPC-53',
      title: 'OPC 53 Grade Cement',
      brand: 'UltraTech',
      unitCode: 'BAG',
      quantityPrecision: 0,
      quantity: '50',
      unitPricePaise: 38000,
      lineSubtotalPaise: 1900000,
      taxRatePercentage: 28,
      taxPaise: 532000,
    },
  ],
  fulfilmentUnits: [
    {
      fulfilmentUnitNumber: 'THZ-2026-1001-FU1',
      partnerDisplayName: 'Sri Sai Steel & Cement',
      deliveryMode: DeliveryMode.PARTNER_MANAGED,
      items: [
        {
          sku: 'CEM-OPC-53',
          title: 'OPC 53 Grade Cement',
          brand: 'UltraTech',
          unitCode: 'BAG',
          quantityPrecision: 0,
          quantity: '50',
          unitPricePaise: 38000,
          lineSubtotalPaise: 1900000,
        },
      ],
      subtotalPaise: 1900000,
      deliveryFeePaise: 75000,
      totalPaise: 1975000,
      fulfilmentStatus: FulfilmentStatus.DELIVERED,
      statusHistory: [
        {
          status: FulfilmentStatus.DELIVERED,
          timestamp: '2026-12-01T14:00:00.000Z',
        },
      ],
      createdAt: '2026-12-01T09:05:00.000Z',
      updatedAt: '2026-12-01T14:00:00.000Z',
    },
    {
      fulfilmentUnitNumber: 'THZ-2026-1001-FU2',
      partnerDisplayName: 'Deccan Aggregates Hub',
      deliveryMode: DeliveryMode.PLATFORM_MANAGED,
      items: [
        {
          sku: 'AGG-20MM',
          title: '20mm Crushed Stone Aggregate',
          brand: 'Deccan',
          unitCode: 'MT',
          quantityPrecision: 2,
          quantity: '10.00',
          unitPricePaise: 95000,
          lineSubtotalPaise: 950000,
        },
      ],
      subtotalPaise: 950000,
      deliveryFeePaise: 75000,
      totalPaise: 1025000,
      fulfilmentStatus: FulfilmentStatus.DISPATCHED,
      statusHistory: [
        {
          status: FulfilmentStatus.DISPATCHED,
          timestamp: '2026-12-02T08:00:00.000Z',
        },
      ],
      createdAt: '2026-12-01T09:05:00.000Z',
      updatedAt: '2026-12-02T08:00:00.000Z',
    },
  ],
  statusHistory: [
    {
      status: ParentOrderStatus.CONFIRMED,
      timestamp: '2026-12-01T09:01:00.000Z',
      reason: 'Payment verified',
    },
  ],
  paymentSummary: {
    status: PaymentStatus.PAID,
    amountPaise: 3579500,
    paidAt: '2026-12-01T09:00:00.000Z',
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Phase 2.3: Customer Order History & Tracking (Frontend)', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated /account/orders visitor to /login?redirect=%2Faccount%2Forders', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/v1/auth/refresh')) {
        return jsonResponse({ success: false, error: { code: 'NO_REFRESH', message: 'No session' } }, 401);
      }
      if (url.includes('/api/v1/storefront/')) {
        return jsonResponse({ success: true, data: { items: [], total: 0, page: 1, limit: 20, totalPages: 1 } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    window.history.replaceState(null, '', '/account/orders');
    render(<App />);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/login');
      expect(window.location.search).toBe('?redirect=%2Faccount%2Forders');
    });
  });

  it('renders order history, handles API retry, and navigates to multi-unit order detail & tracking', async () => {
    let listAttempts = 0;

    const page1Data: ICustomerOrderListResponseDto = {
      items: [
        {
          orderNumber: 'THZ-2026-1001',
          orderStatus: ParentOrderStatus.PARTIALLY_FULFILLED,
          paymentStatus: PaymentStatus.PAID,
          currency: 'INR',
          itemCount: 2,
          fulfilmentUnitCount: 2,
          fulfilmentStatuses: [FulfilmentStatus.DELIVERED, FulfilmentStatus.DISPATCHED],
          materialSubtotalPaise: 2850000,
          deliveryFeePaise: 150000,
          taxTotalPaise: 579500,
          grandTotalPaise: 3579500,
          deliveryCity: 'Hyderabad',
          deliveryPincode: '500032',
          createdAt: '2026-12-01T09:00:00.000Z',
          updatedAt: '2026-12-02T08:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
      hasNextPage: false,
      hasPrevPage: false,
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);

      if (url.includes('/api/v1/auth/refresh')) {
        return jsonResponse({
          success: true,
          data: { tokens: { accessToken: 'valid-jwt-token', expiresIn: 900, tokenType: 'Bearer' } },
        });
      }
      if (url.includes('/api/v1/auth/me')) {
        return jsonResponse({ success: true, data: { user: mockUser } });
      }
      if (url.includes('/api/v1/customer/orders/THZ-2026-1001')) {
        return jsonResponse({ success: true, data: mockOrderDetail });
      }
      if (url.includes('/api/v1/customer/orders')) {
        listAttempts += 1;
        if (listAttempts === 1) {
          return jsonResponse(
            { success: false, error: { code: 'TEMP_ERROR', message: 'Order service busy' } },
            500,
          );
        }
        return jsonResponse({ success: true, data: page1Data });
      }
      if (url.includes('/api/v1/cart')) {
        return jsonResponse({ success: true, data: { items: [], itemCount: 0, materialSubtotalPaise: 0 } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    window.history.replaceState(null, '', '/account/orders');
    render(<App />);

    expect(await screen.findByText(/Order service busy/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    expect(await screen.findByText('THZ-2026-1001')).toBeInTheDocument();
    expect(screen.getByText(/Hyderabad \(500032\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Order Details & Tracking/i }));

    expect(await screen.findByRole('heading', { name: /Order THZ-2026-1001/i })).toBeInTheDocument();
    expect(screen.getByText('OPC 53 Grade Cement')).toBeInTheDocument();
    expect(screen.getByText('Sri Sai Steel & Cement')).toBeInTheDocument();
    expect(screen.getByText('Deccan Aggregates Hub')).toBeInTheDocument();
    expect(screen.getByText('THZ-2026-1001-FU1')).toBeInTheDocument();
    expect(screen.getByText('THZ-2026-1001-FU2')).toBeInTheDocument();
    expect(
      screen.getByText(/Live vehicle GPS, courier contact, and delivery OTP verification are not available/i),
    ).toBeInTheDocument();
  });

  it('displays Order Not Found for missing order and redirects to /login on 401 session expiry', async () => {
    let refreshCount = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);

      if (url.includes('/api/v1/auth/refresh')) {
        refreshCount += 1;
        if (refreshCount === 1) {
          return jsonResponse({
            success: true,
            data: { tokens: { accessToken: 'valid-jwt-token', expiresIn: 900, tokenType: 'Bearer' } },
          });
        }
        return jsonResponse(
          { success: false, error: { code: 'REFRESH_EXPIRED', message: 'Refresh expired' } },
          401,
        );
      }
      if (url.includes('/api/v1/auth/me')) {
        return jsonResponse({ success: true, data: { user: mockUser } });
      }
      if (url.includes('/api/v1/customer/orders/THZ-9999-9999')) {
        return jsonResponse(
          { success: false, error: { code: 'ORDER_NOT_FOUND', message: 'Order not found' } },
          404,
        );
      }
      if (url.includes('/api/v1/customer/orders')) {
        return jsonResponse(
          { success: false, error: { code: 'SESSION_EXPIRED', message: 'Session expired' } },
          401,
        );
      }
      if (url.includes('/api/v1/cart')) {
        return jsonResponse({ success: true, data: { items: [], itemCount: 0, materialSubtotalPaise: 0 } });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    window.history.replaceState(null, '', '/account/orders/THZ-9999-9999');
    render(<App />);

    expect(await screen.findByRole('heading', { name: /Order Not Found/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Back to Order History/i }));
    await waitFor(() => {
      expect(window.location.pathname).toBe('/login');
    });
  });
});
