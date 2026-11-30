import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  ParentOrderStatus,
  PaymentStatus,
  PermissionCode,
  UserStatus,
  UserType,
  type IAuthUser,
  type IAdminOrderListItemDto,
  type IAdminOrderListResponseDto,
} from '@thehomez/shared-types';
import { useAuth } from '../../../providers/AuthProvider.js';
import { orderClient } from '../api/order-client.js';
import { OrderDirectoryPage } from './OrderDirectoryPage.js';

vi.mock('../../../providers/AuthProvider.js', () => ({ useAuth: vi.fn() }));
vi.mock('../api/order-client.js', () => ({
  orderClient: {
    listOrders: vi.fn(),
    getOrderById: vi.fn(),
    cancelOrder: vi.fn(),
    reassignPartner: vi.fn(),
    updateFulfilmentStatus: vi.fn(),
  },
}));

const staffWithOrderRead: IAuthUser = {
  id: 'staff-order-reader',
  phone: '+919999999999',
  email: 'staff@thehomez.com',
  userType: UserType.STAFF,
  status: UserStatus.ACTIVE,
  roles: ['SUPER_ADMIN'],
  permissions: [PermissionCode.ORDER_READ, PermissionCode.ORDER_CANCEL],
  createdAt: '2026-01-01T00:00:00.000Z',
};

const staffWithoutOrderRead: IAuthUser = {
  id: 'staff-catalog-only',
  phone: '+918888888888',
  email: 'catalog-staff@thehomez.com',
  userType: UserType.STAFF,
  status: UserStatus.ACTIVE,
  roles: ['CATALOG_OPERATOR'],
  permissions: [PermissionCode.CATALOG_READ],
  createdAt: '2026-01-01T00:00:00.000Z',
};

const mockOrder1: IAdminOrderListItemDto = {
  id: '507f1f77bcf86cd799439001',
  orderNumber: 'ORD-2026-0001',
  customerId: '507f1f77bcf86cd799439011',
  customerName: 'Ramesh Builders',
  customerPhone: '+919876543210',
  customerSegment: 'B2B',
  deliveryAddress: {
    addressId: 'addr-1',
    label: 'Site A',
    recipientName: 'Ramesh',
    phone: '+919876543210',
    streetAddress: '123 Outer Ring Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560001',
  },
  serviceAreaId: '507f1f77bcf86cd799439031',
  serviceAreaName: 'Bengaluru Central',
  itemCount: 5,
  fulfilmentUnitCount: 2,
  materialSubtotalPaise: 4500000,
  deliveryFeePaise: 150000,
  taxTotalPaise: 810000,
  grandTotalPaise: 5460000, // ₹54,600.00
  orderStatus: ParentOrderStatus.CONFIRMED,
  paymentStatus: PaymentStatus.PAID,
  createdAt: '2026-02-15T10:30:00.000Z',
  updatedAt: '2026-02-15T10:30:00.000Z',
};

const mockOrder2: IAdminOrderListItemDto = {
  id: '507f1f77bcf86cd799439002',
  orderNumber: 'ORD-2026-0002',
  customerId: '507f1f77bcf86cd799439012',
  customerName: 'Suresh Kumar',
  customerPhone: '+919876543211',
  customerSegment: 'B2C',
  deliveryAddress: {
    addressId: 'addr-2',
    label: 'Home',
    recipientName: 'Suresh',
    phone: '+919876543211',
    streetAddress: '45 Lake View Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560034',
  },
  serviceAreaId: '507f1f77bcf86cd799439031',
  serviceAreaName: 'Bengaluru Central',
  itemCount: 2,
  fulfilmentUnitCount: 1,
  materialSubtotalPaise: 1200000,
  deliveryFeePaise: 50000,
  taxTotalPaise: 216000,
  grandTotalPaise: 1466000, // ₹14,660.00
  orderStatus: ParentOrderStatus.PARTIALLY_FULFILLED,
  paymentStatus: PaymentStatus.PAID,
  createdAt: '2026-02-16T12:00:00.000Z',
  updatedAt: '2026-02-16T12:00:00.000Z',
};

const mockListResponse: IAdminOrderListResponseDto = {
  items: [mockOrder1, mockOrder2],
  total: 2,
  page: 1,
  limit: 20,
  totalPages: 1,
  hasNextPage: false,
  hasPrevPage: false,
};

function renderComponent() {
  return render(
    <MemoryRouter initialEntries={['/orders']}>
      <Routes>
        <Route path="/orders" element={<OrderDirectoryPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('OrderDirectoryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders permission denied alert when ORDER_READ permission is missing', () => {
    vi.mocked(useAuth).mockReturnValue({
      user: staffWithoutOrderRead,
      signOut: vi.fn(),
      signIn: vi.fn(),
      refreshUser: vi.fn(),
    } as any);

    renderComponent();

    expect(screen.getByText('ORDER_READ permission required')).toBeInTheDocument();
    expect(orderClient.listOrders).not.toHaveBeenCalled();
  });

  it('renders order directory page header and orders table with formatted values', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: staffWithOrderRead,
      signOut: vi.fn(),
      signIn: vi.fn(),
      refreshUser: vi.fn(),
    } as any);
    vi.mocked(orderClient.listOrders).mockResolvedValueOnce(mockListResponse);

    renderComponent();

    // Check heading
    expect(screen.getByText('COMMERCE & PLATFORM')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /orders/i, level: 1 })).toBeInTheDocument();

    // Wait for table to populate
    await waitFor(() => {
      expect(screen.getByText('ORD-2026-0001')).toBeInTheDocument();
      expect(screen.getByText('ORD-2026-0002')).toBeInTheDocument();
    });

    // Check customer names
    expect(screen.getByText('Ramesh Builders')).toBeInTheDocument();
    expect(screen.getByText('Suresh Kumar')).toBeInTheDocument();

    // Check service area
    expect(screen.getAllByText('Bengaluru Central')).toHaveLength(2);

    // Check currency formatted grand totals
    expect(screen.getByText('₹54,600.00')).toBeInTheDocument();
    expect(screen.getByText('₹14,660.00')).toBeInTheDocument();

    // Check status tags
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByText('Partially Fulfilled')).toBeInTheDocument();
  });

  it('handles search input and applies search immediately on enter', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: staffWithOrderRead,
      signOut: vi.fn(),
      signIn: vi.fn(),
      refreshUser: vi.fn(),
    } as any);
    vi.mocked(orderClient.listOrders).mockResolvedValueOnce(mockListResponse);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('ORD-2026-0001')).toBeInTheDocument();
    });

    const searchInput = screen.getByTestId('order-search-input');
    fireEvent.change(searchInput, { target: { value: 'ORD-2026-0001' } });
    fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(orderClient.listOrders).toHaveBeenCalledWith(
        expect.objectContaining({
          search: 'ORD-2026-0001',
          page: 1,
        }),
      );
    });
  });

  it('renders empty state when no orders match', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: staffWithOrderRead,
      signOut: vi.fn(),
      signIn: vi.fn(),
      refreshUser: vi.fn(),
    } as any);
    vi.mocked(orderClient.listOrders).mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
      hasNextPage: false,
      hasPrevPage: false,
    });

    renderComponent();

    await waitFor(() => {
      expect(
        screen.getByText('No orders recorded on the platform yet.'),
      ).toBeInTheDocument();
    });
  });

  it('renders error alert with retry button on API failure', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: staffWithOrderRead,
      signOut: vi.fn(),
      signIn: vi.fn(),
      refreshUser: vi.fn(),
    } as any);
    vi.mocked(orderClient.listOrders).mockRejectedValueOnce(
      new Error('Failed to load orders from network'),
    );

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Network Connection Failure')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
    });
  });
});
