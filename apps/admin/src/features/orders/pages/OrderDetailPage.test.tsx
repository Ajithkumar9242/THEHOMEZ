import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  DeliveryMode,
  FulfilmentStatus,
  ParentOrderStatus,
  PaymentStatus,
  PermissionCode,
  UserStatus,
  UserType,
  type IAuthUser,
  type IAdminOrderDetailDto,
} from '@thehomez/shared-types';
import { ApiError } from '../../../services/api-client.js';
import { useAuth } from '../../../providers/AuthProvider.js';
import { orderClient } from '../api/order-client.js';
import { OrderDetailPage } from './OrderDetailPage.js';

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
vi.mock('../../partners/api/partner-client.js', () => ({
  partnerClient: {
    listPartners: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  },
}));

const superAdminUser: IAuthUser = {
  id: 'staff-super-admin',
  phone: '+919999999999',
  email: 'admin@thehomez.com',
  userType: UserType.STAFF,
  status: UserStatus.ACTIVE,
  roles: ['SUPER_ADMIN'],
  permissions: [
    PermissionCode.ORDER_READ,
    PermissionCode.ORDER_CANCEL,
    PermissionCode.ORDER_REASSIGN,
    PermissionCode.FULFILMENT_UPDATE,
  ],
  createdAt: '2026-01-01T00:00:00.000Z',
};

const readOnlyAdmin: IAuthUser = {
  id: 'staff-reader',
  phone: '+918888888888',
  email: 'reader@thehomez.com',
  userType: UserType.STAFF,
  status: UserStatus.ACTIVE,
  roles: ['SUPPORT_AGENT'],
  permissions: [PermissionCode.ORDER_READ],
  createdAt: '2026-01-01T00:00:00.000Z',
};

const mockOrderDetail: IAdminOrderDetailDto = {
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
    landmark: 'Opposite Metro Station',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560001',
    siteContactPerson: {
      name: 'Anand Supervisor',
      phone: '+919876543219',
    },
    heavyVehicleAccessInstructions: '16-wheelers allowed between 10am-4pm',
  },
  serviceAreaId: '507f1f77bcf86cd799439031',
  serviceAreaName: 'Bengaluru Central',
  itemCount: 2,
  fulfilmentUnitCount: 1,
  materialSubtotalPaise: 4500000,
  deliveryFeePaise: 150000,
  taxTotalPaise: 810000,
  grandTotalPaise: 5460000,
  orderStatus: ParentOrderStatus.CONFIRMED,
  paymentStatus: PaymentStatus.PAID,
  paymentMethod: 'ONLINE_UPI',
  paymentDetails: {
    gateway: 'RAZORPAY',
    gatewayPaymentId: 'pay_ABC123XYZ',
    amountPaise: 5460000,
    status: PaymentStatus.PAID,
  },
  items: [
    {
      productId: '507f1f77bcf86cd799439041',
      sku: 'CEM-ULTR-50KG',
      title: 'UltraTech Super Cement 50kg',
      brand: 'UltraTech',
      unitCode: 'BAG',
      quantityPrecision: 0,
      quantity: '50',
      unitPricePaise: 38000,
      lineSubtotalPaise: 1900000,
      taxRatePercentage: 18,
      taxPaise: 342000,
    },
    {
      productId: '507f1f77bcf86cd799439042',
      sku: 'STEEL-TMT-12MM',
      title: 'Tata Tiscon 550D TMT Rebar 12mm',
      brand: 'Tata Steel',
      unitCode: 'TON',
      quantityPrecision: 3,
      quantity: '0.500',
      unitPricePaise: 5200000,
      lineSubtotalPaise: 2600000,
      taxRatePercentage: 18,
      taxPaise: 468000,
    },
  ],
  fulfilmentUnits: [
    {
      id: '507f1f77bcf86cd799439051',
      fulfilmentUnitNumber: 'FU-2026-0001-01',
      parentOrderId: '507f1f77bcf86cd799439001',
      partnerId: '507f1f77bcf86cd799439061',
      partnerBusinessName: 'Apex Building Supplies',
      deliveryMode: DeliveryMode.PARTNER_MANAGED,
      items: [
        {
          productId: '507f1f77bcf86cd799439041',
          sku: 'CEM-ULTR-50KG',
          title: 'UltraTech Super Cement 50kg',
          brand: 'UltraTech',
          unitCode: 'BAG',
          quantityPrecision: 0,
          quantity: '50',
          unitPricePaise: 38000,
          lineSubtotalPaise: 1900000,
        },
      ],
      subtotalPaise: 1900000,
      deliveryFeePaise: 50000,
      totalPaise: 1950000,
      fulfilmentStatus: FulfilmentStatus.ACCEPTED,
      statusHistory: [
        {
          status: FulfilmentStatus.PENDING_ASSIGNMENT,
          changedBy: 'SYSTEM',
          timestamp: '2026-02-15T10:30:00.000Z',
        },
        {
          status: FulfilmentStatus.ASSIGNED,
          changedBy: 'SYSTEM',
          timestamp: '2026-02-15T10:32:00.000Z',
        },
        {
          status: FulfilmentStatus.ACCEPTED,
          changedBy: 'PARTNER',
          timestamp: '2026-02-15T10:45:00.000Z',
          reason: 'Partner confirmed inventory available for loading',
        },
      ],
      createdAt: '2026-02-15T10:30:00.000Z',
      updatedAt: '2026-02-15T10:45:00.000Z',
    },
  ],
  statusHistory: [
    {
      status: ParentOrderStatus.CONFIRMED,
      changedBy: 'SYSTEM',
      timestamp: '2026-02-15T10:30:00.000Z',
    },
  ],
  auditLogs: [
    {
      id: 'log-1',
      orderId: '507f1f77bcf86cd799439001',
      action: 'ORDER_PLACED',
      actorId: 'customer-1',
      actorEmail: 'customer@example.com',
      actorRole: 'CUSTOMER',
      reason: 'Order placed via storefront checkout',
      createdAt: '2026-02-15T10:30:00.000Z',
    },
  ],
  createdAt: '2026-02-15T10:30:00.000Z',
  updatedAt: '2026-02-15T10:45:00.000Z',
};

function renderComponent(orderId = '507f1f77bcf86cd799439001') {
  return render(
    <MemoryRouter initialEntries={[`/orders/${orderId}`]}>
      <Routes>
        <Route path="/orders/:orderId" element={<OrderDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('OrderDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders order detail overview, customer info, delivery site, financial breakdown and items', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: superAdminUser,
      signOut: vi.fn(),
      signIn: vi.fn(),
      refreshUser: vi.fn(),
    } as any);
    vi.mocked(orderClient.getOrderById).mockResolvedValueOnce(mockOrderDetail);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('ORD-2026-0001')).toBeInTheDocument();
    });

    // Check Customer details
    expect(screen.getByText('Ramesh Builders')).toBeInTheDocument();
    expect(screen.getByText('+919876543210')).toBeInTheDocument();

    // Check Delivery site details
    expect(screen.getByText(/123 Outer Ring Road/)).toBeInTheDocument();
    expect(screen.getByText('560001')).toBeInTheDocument();
    expect(screen.getByText(/Anand Supervisor/)).toBeInTheDocument();
    expect(screen.getByText('16-wheelers allowed between 10am-4pm')).toBeInTheDocument();

    // Check Financial breakdown
    expect(screen.getByText('₹54,600.00')).toBeInTheDocument();
    expect(screen.getByText('pay_ABC123XYZ')).toBeInTheDocument();

    // Check Line items
    expect(screen.getByText('UltraTech Super Cement 50kg')).toBeInTheDocument();
    expect(screen.getByText('Tata Tiscon 550D TMT Rebar 12mm')).toBeInTheDocument();

    // Check Fulfilment unit
    expect(screen.getByText('FU-2026-0001-01')).toBeInTheDocument();
    expect(screen.getByText('Apex Building Supplies')).toBeInTheDocument();

    // Check Audit trail
    expect(screen.getByText('ORDER_PLACED')).toBeInTheDocument();
  });

  it('handles 404 Not Found error gracefully', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: superAdminUser,
      signOut: vi.fn(),
      signIn: vi.fn(),
      refreshUser: vi.fn(),
    } as any);
    vi.mocked(orderClient.getOrderById).mockRejectedValueOnce(
      new ApiError('Order not found', 404, 'ORDER_NOT_FOUND'),
    );

    renderComponent('unknown-id');

    await waitFor(() => {
      expect(screen.getByText('Order Not Found')).toBeInTheDocument();
    });
  });

  it('permits order cancellation when user has ORDER_CANCEL permission', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: superAdminUser,
      signOut: vi.fn(),
      signIn: vi.fn(),
      refreshUser: vi.fn(),
    } as any);
    vi.mocked(orderClient.getOrderById).mockResolvedValueOnce(mockOrderDetail);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByTestId('cancel-order-button')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('cancel-order-button'));

    expect(screen.getByText(/Cancel Order ORD-2026-0001/i)).toBeInTheDocument();

    // Fill in cancellation reason
    const reasonInput = screen.getByTestId('cancel-order-reason-input');
    fireEvent.change(reasonInput, {
      target: { value: 'Customer requested cancellation due to heavy site rain' },
    });

    const updatedCancelledOrder: IAdminOrderDetailDto = {
      ...mockOrderDetail,
      orderStatus: ParentOrderStatus.CANCELLED,
      paymentStatus: PaymentStatus.REFUND_PENDING,
      statusHistory: [
        ...mockOrderDetail.statusHistory,
        {
          status: ParentOrderStatus.CANCELLED,
          changedBy: 'admin@thehomez.com',
          timestamp: '2026-02-15T11:00:00.000Z',
          reason: 'Customer requested cancellation due to heavy site rain',
        },
      ],
    };
    vi.mocked(orderClient.cancelOrder).mockResolvedValueOnce(updatedCancelledOrder);

    fireEvent.click(screen.getByTestId('confirm-cancel-order-btn'));

    await waitFor(() => {
      expect(orderClient.cancelOrder).toHaveBeenCalledWith('507f1f77bcf86cd799439001', {
        reason: 'Customer requested cancellation due to heavy site rain',
      });
      expect(screen.getByText('Parent order cancelled successfully.')).toBeInTheDocument();
    });
  });

  it('hides action buttons for read-only staff without administrative action permissions', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: readOnlyAdmin,
      signOut: vi.fn(),
      signIn: vi.fn(),
      refreshUser: vi.fn(),
    } as any);
    vi.mocked(orderClient.getOrderById).mockResolvedValueOnce(mockOrderDetail);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('ORD-2026-0001')).toBeInTheDocument();
    });

    expect(screen.queryByTestId('cancel-order-button')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('reassign-unit-btn-507f1f77bcf86cd799439051'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('update-status-unit-btn-507f1f77bcf86cd799439051'),
    ).not.toBeInTheDocument();
  });

  it('permits retry via Update Status for FAILED_DELIVERY while blocking partner reassignment', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: superAdminUser,
      signOut: vi.fn(),
      signIn: vi.fn(),
      refreshUser: vi.fn(),
    } as any);

    const baseUnit = mockOrderDetail.fulfilmentUnits[0]!;
    const failedDeliveryOrder: IAdminOrderDetailDto = {
      ...mockOrderDetail,
      orderStatus: ParentOrderStatus.PARTIALLY_FULFILLED,
      fulfilmentUnits: [
        {
          ...baseUnit,
          fulfilmentStatus: FulfilmentStatus.FAILED_DELIVERY,
        },
      ],
    };
    vi.mocked(orderClient.getOrderById).mockResolvedValueOnce(failedDeliveryOrder);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('ORD-2026-0001')).toBeInTheDocument();
    });

    // Update Status button MUST be visible for FAILED_DELIVERY (non-terminal retry)
    expect(
      screen.getByTestId('update-status-unit-btn-507f1f77bcf86cd799439051'),
    ).toBeInTheDocument();

    // Reassign Partner button MUST NOT be visible for FAILED_DELIVERY
    expect(
      screen.queryByTestId('reassign-unit-btn-507f1f77bcf86cd799439051'),
    ).not.toBeInTheDocument();
  });

  it('hides update status and reassign actions for terminal sub-orders (DELIVERED, CANCELLED, RETURNED)', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: superAdminUser,
      signOut: vi.fn(),
      signIn: vi.fn(),
      refreshUser: vi.fn(),
    } as any);

    const baseUnit = mockOrderDetail.fulfilmentUnits[0]!;
    const terminalUnitsOrder: IAdminOrderDetailDto = {
      ...mockOrderDetail,
      fulfilmentUnits: [
        {
          ...baseUnit,
          id: 'unit-delivered-1',
          fulfilmentUnitNumber: 'FU-DELIVERED',
          fulfilmentStatus: FulfilmentStatus.DELIVERED,
        },
        {
          ...baseUnit,
          id: 'unit-cancelled-2',
          fulfilmentUnitNumber: 'FU-CANCELLED',
          fulfilmentStatus: FulfilmentStatus.CANCELLED,
        },
        {
          ...baseUnit,
          id: 'unit-returned-3',
          fulfilmentUnitNumber: 'FU-RETURNED',
          fulfilmentStatus: FulfilmentStatus.RETURNED,
        },
      ],
    };
    vi.mocked(orderClient.getOrderById).mockResolvedValueOnce(terminalUnitsOrder);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('FU-DELIVERED')).toBeInTheDocument();
      expect(screen.getByText('FU-CANCELLED')).toBeInTheDocument();
      expect(screen.getByText('FU-RETURNED')).toBeInTheDocument();
    });

    // DELIVERED unit: neither button visible
    expect(screen.queryByTestId('update-status-unit-btn-unit-delivered-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('reassign-unit-btn-unit-delivered-1')).not.toBeInTheDocument();

    // CANCELLED unit: neither button visible
    expect(screen.queryByTestId('update-status-unit-btn-unit-cancelled-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('reassign-unit-btn-unit-cancelled-2')).not.toBeInTheDocument();

    // RETURNED unit: neither button visible
    expect(screen.queryByTestId('update-status-unit-btn-unit-returned-3')).not.toBeInTheDocument();
    expect(screen.queryByTestId('reassign-unit-btn-unit-returned-3')).not.toBeInTheDocument();
  });
});
