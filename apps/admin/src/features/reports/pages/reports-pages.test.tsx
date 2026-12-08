import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PermissionCode, UserStatus, UserType, type IReportOverviewDto } from '@thehomez/shared-types';
import * as authProvider from '../../../providers/AuthProvider.js';
import { reportsClient } from '../api/reports-client.js';
import { ReportsPage } from './ReportsPage.js';

function makeMetric(value: number | null, label: string, isAvailable = true, sourceOfTruth = 'orders') {
  return {
    value,
    label,
    isAvailable,
    status: (isAvailable ? 'active' : 'deferred') as 'active' | 'deferred',
    definitionNote: `${label} note`,
    grossOrNet: 'NOT_APPLICABLE' as const,
    taxTreatment: 'NOT_APPLICABLE' as const,
    deliveryFeeTreatment: 'NOT_APPLICABLE' as const,
    timestampBasis: 'CREATED_AT' as const,
    sourceOfTruth,
    previousPeriodValue: null,
    changePercentage: null,
  };
}

const sampleOverview: IReportOverviewDto = {
  generatedAt: '2026-06-01T10:00:00.000Z',
  timezone: 'Asia/Kolkata',
  appliedFilters: {
    dateRange: '30d',
    startDate: '2026-05-02T18:30:00.000Z',
    endDate: '2026-06-01T18:29:59.999Z',
    serviceAreaId: null,
    customerSegment: null,
    partnerId: null,
  },
  kpis: {
    totalOrders: makeMetric(0, 'Total Orders', true, 'orders'),
    completedOrders: makeMetric(0, 'Delivered Orders', true, 'orders'),
    cancelledOrders: makeMetric(0, 'Cancelled Orders', true, 'orders'),
    grossSalesPaise: makeMetric(0, 'Gross Order Total', true, 'orders.grandTotalPaise'),
    materialSubtotalPaise: makeMetric(0, 'Material Subtotal', true, 'orders.materialSubtotalPaise'),
    avgFulfilmentHours: makeMetric(null, 'Avg Fulfilment Time (hrs)', false, 'fulfilment_units'),
    activePartners: makeMetric(4, 'Active Partners', true, 'partners'),
    publishedProducts: makeMetric(12, 'Published Products', true, 'products'),
    totalCustomers: makeMetric(null, 'Registered Customers', false, 'users'),
  },
  ordersByStatus: [],
  ordersByPaymentStatus: [],
  ordersBySegment: [],
  geographyBreakdown: [],
  productPerformance: [],
  partnerPerformance: [],
  deferredMetrics: [
    {
      key: 'refunds',
      label: 'Refunds & Return Volume',
      decisionId: 8,
      reason: 'Pending Business Decision #8 (Return & Refund Policy); no RefundRequest model exists.',
    },
  ],
};

describe('ReportsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders 403 permission warning when staff lacks Reports permissions', () => {
    vi.spyOn(authProvider, 'useAuth').mockReturnValue({
      user: {
        id: 'staff-1',
        phone: '+919800000000',
        userType: UserType.STAFF,
        status: UserStatus.ACTIVE,
        roles: ['CATALOG_MANAGER'],
        permissions: [PermissionCode.CATALOG_READ],
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      status: 'signed-in',
      signIn: vi.fn(),
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Permission required')).toBeInTheDocument();
  });

  it('distinguishes genuine 0 metrics from Unavailable metrics and renders deferred decisions tab', async () => {
    vi.spyOn(authProvider, 'useAuth').mockReturnValue({
      user: {
        id: 'staff-2',
        phone: '+919800000001',
        userType: UserType.STAFF,
        status: UserStatus.ACTIVE,
        roles: ['OPS_MANAGER'],
        permissions: [PermissionCode.ORDER_READ, PermissionCode.PARTNER_READ],
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      status: 'signed-in',
      signIn: vi.fn(),
      signOut: vi.fn(),
    });

    const getOverviewSpy = vi
      .spyOn(reportsClient, 'getOverview')
      .mockResolvedValue(sampleOverview);

    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(getOverviewSpy).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByText('Reports & Analytics')).toBeInTheDocument();
    expect(screen.getByText('Total Orders')).toBeInTheDocument();
    expect(screen.getByText('Registered Customers')).toBeInTheDocument();
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThanOrEqual(2);

    const deferredTab = screen.getByRole('tab', { name: /Unavailable \/ Deferred Metrics/i });
    fireEvent.click(deferredTab);
    expect(await screen.findByText('Refunds & Return Volume')).toBeInTheDocument();
    expect(screen.getByText('Decision #8')).toBeInTheDocument();
  });
});
