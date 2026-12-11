import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  UserStatus,
  UserType,
  type IAuthUser,
  type IPartnerProductDto,
  type IPartnerServiceAreaItem,
} from '@thehomez/shared-types';
import { AuthProvider } from '../providers/AuthProvider.tsx';
import { ThemeProvider } from '../providers/ThemeProvider.tsx';
import { ApiError, partnerAuthApi } from '../services/api-client.ts';
import { availabilityApi } from '../features/availability/api/availability-client.ts';
import { AvailabilityPage } from './AvailabilityPage.tsx';

const mockPartner: IAuthUser = {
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

const mockServiceAreas: IPartnerServiceAreaItem[] = [
  {
    id: '507f1f77bcf86cd799439033',
    code: 'BLR-CENTRAL',
    name: 'Bengaluru Central',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincodesCount: 5,
    isActive: true,
  },
];

const mockItem: IPartnerProductDto = {
  id: '507f1f77bcf86cd799439044',
  partnerId: '507f1f77bcf86cd799439022',
  productId: '507f1f77bcf86cd799439055',
  variantId: null,
  serviceAreaId: '507f1f77bcf86cd799439033',
  isAvailable: true,
  partnerCustomSku: 'YARD-CEM-01',
  minLeadTimeHours: 6,
  version: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  product: {
    title: 'OPC 53 Grade Cement',
    brand: 'UltraTech',
    slug: 'opc-53-cement',
    sku: 'CEM-OPC53-50KG',
    hasVariants: false,
    images: [],
    unitCode: 'BAG',
  },
  serviceArea: {
    code: 'BLR-CENTRAL',
    name: 'Bengaluru Central',
    city: 'Bengaluru',
    state: 'Karnataka',
  },
};

function setDesktopMatchMedia(isDesktop: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: isDesktop
        ? query.includes('min-width: 768px') || query.includes('min-width: 992px')
        : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

function renderAvailabilityPage() {
  return render(
    <MemoryRouter initialEntries={['/availability']}>
      <ThemeProvider>
        <AuthProvider>
          <AvailabilityPage />
        </AuthProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('AvailabilityPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    setDesktopMatchMedia(true);

    vi.spyOn(partnerAuthApi, 'refresh').mockResolvedValue('valid-token');
    vi.spyOn(partnerAuthApi, 'me').mockResolvedValue(mockPartner);
    vi.spyOn(availabilityApi, 'listCategories').mockResolvedValue([
      {
        id: '507f1f77bcf86cd799439066',
        slug: 'cement',
        name: 'Cement',
        parentId: null,
        level: 0,
        displayOrder: 1,
        isActive: true,
        subcategories: [],
      },
    ]);
    vi.spyOn(availabilityApi, 'listPartnerServiceAreas').mockResolvedValue(mockServiceAreas);
    vi.spyOn(availabilityApi, 'getCounts').mockResolvedValue({
      total: 1,
      available: 1,
      unavailable: 0,
    });
    vi.spyOn(availabilityApi, 'list').mockResolvedValue({
      success: true,
      data: [mockItem],
      pagination: {
        page: 1,
        limit: 20,
        totalItems: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    });
  });

  it('renders summary counts and product availability table', async () => {
    renderAvailabilityPage();

    await waitFor(() => {
      expect(screen.getByText('OPC 53 Grade Cement')).toBeInTheDocument();
    });

    expect(screen.getByText('Total Linked SKUs')).toBeInTheDocument();
    expect(screen.getByText('CEM-OPC53-50KG')).toBeInTheDocument();
    expect(screen.getByText(/Custom: YARD-CEM-01/)).toBeInTheDocument();
    expect(screen.getByText('6 hrs')).toBeInTheDocument();
  });

  it('handles search filtering and empty state', async () => {
    const listSpy = vi.spyOn(availabilityApi, 'list').mockResolvedValueOnce({
      success: true,
      data: [mockItem],
      pagination: {
        page: 1,
        limit: 20,
        totalItems: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    }).mockResolvedValueOnce({
      success: true,
      data: [],
      pagination: {
        page: 1,
        limit: 20,
        totalItems: 0,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    });

    renderAvailabilityPage();
    await screen.findByText('OPC 53 Grade Cement');

    const searchInput = screen.getByPlaceholderText(/search by product name, brand, or sku/i);
    fireEvent.change(searchInput, { target: { value: 'nonexistent' } });
    fireEvent.keyDown(searchInput, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(listSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: 'nonexistent', page: 1 }),
        expect.any(AbortSignal),
      );
    });
    expect(
      await screen.findByText(/no availability records match your active filters/i),
    ).toBeInTheDocument();
  });

  it('opens edit modal, validates lead time, and saves changes via PUT', async () => {
    const setSpy = vi
      .spyOn(availabilityApi, 'setAvailability')
      .mockResolvedValueOnce({ ...mockItem, minLeadTimeHours: 12 });

    renderAvailabilityPage();
    const editBtn = await screen.findByRole('button', { name: /edit opc 53 grade cement/i });
    fireEvent.click(editBtn);

    expect(await screen.findByText('Edit Availability Link')).toBeInTheDocument();

    const leadTimeInput = screen.getByRole('spinbutton');
    fireEvent.change(leadTimeInput, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(setSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          productId: mockItem.productId,
          serviceAreaId: mockItem.serviceAreaId,
          minLeadTimeHours: 12,
        }),
      );
    });
  });

  it('displays error state and retries loading', async () => {
    const listSpy = vi
      .spyOn(availabilityApi, 'list')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({
        success: true,
        data: [mockItem],
        pagination: {
          page: 1,
          limit: 20,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      });

    renderAvailabilityPage();

    const retryBtn = await screen.findByRole('button', { name: /retry/i });
    expect(screen.getByText('Unable to load availability')).toBeInTheDocument();
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('OPC 53 Grade Cement')).toBeInTheDocument();
  });

  it('renders responsive mobile cards and respects dark theme', async () => {
    setDesktopMatchMedia(false);
    window.localStorage.setItem('thehomez_partner_theme', 'dark');

    renderAvailabilityPage();

    await waitFor(() => {
      expect(screen.getByText('OPC 53 Grade Cement')).toBeInTheDocument();
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(screen.getByText(/Lead time: 6 hrs/i)).toBeInTheDocument();
  });

  it('refreshes state and shows conflict message on stale version 409 during toggle', async () => {
    const listSpy = vi
      .spyOn(availabilityApi, 'list')
      .mockResolvedValueOnce({
        success: true,
        data: [mockItem],
        pagination: {
          page: 1,
          limit: 20,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      })
      .mockResolvedValueOnce({
        success: true,
        data: [{ ...mockItem, isAvailable: false }],
        pagination: {
          page: 1,
          limit: 20,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      });
    vi.spyOn(availabilityApi, 'toggleAvailability').mockRejectedValueOnce(
      new ApiError('Version mismatch', 409, 'CONFLICT'),
    );

    renderAvailabilityPage();
    await screen.findByText('OPC 53 Grade Cement');

    // Toggle switch (triggers Popconfirm because item is currently In Stock)
    const toggleSwitch = screen.getByRole('switch', {
      name: /toggle availability for opc 53 grade cement/i,
    });
    fireEvent.click(toggleSwitch);
    const confirmBtn = await screen.findByRole('button', { name: /mark out of stock/i });
    fireEvent.click(confirmBtn);

    expect(
      await screen.findByText(/version conflict.*refreshing latest availability/i),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledTimes(2);
    });
  });

  it('handles bulk update success and failure with refresh', async () => {
    const batchSpy = vi
      .spyOn(availabilityApi, 'batchUpdate')
      .mockResolvedValueOnce({ updatedCount: 1, updatedIds: [mockItem.id] })
      .mockRejectedValueOnce(new ApiError('Batch conflict', 409, 'CONFLICT'));

    renderAvailabilityPage();
    await screen.findByText('OPC 53 Grade Cement');

    // Select first row checkbox
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[1]!);

    const markInStockBtn = await screen.findByRole('button', { name: /mark in stock/i });
    fireEvent.click(markInStockBtn);

    await waitFor(() => {
      expect(batchSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText(/updated 1 item\(s\) to in stock/i)).toBeInTheDocument();

    // Re-select row and trigger failed batch update
    const checkboxes2 = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes2[1]!);
    const markInStockBtn2 = await screen.findByRole('button', { name: /mark in stock/i });
    fireEvent.click(markInStockBtn2);

    expect(
      await screen.findByText(/one or more selected items changed concurrently/i),
    ).toBeInTheDocument();
  });

  it('opens availability history drawer, maps DTO, and handles error/empty states', async () => {
    const historySpy = vi
      .spyOn(availabilityApi, 'getHistory')
      .mockRejectedValueOnce(new ApiError('Forbidden', 403, 'FORBIDDEN'))
      .mockResolvedValueOnce({
        success: true,
        data: [
          {
            id: 'h1',
            partnerProductId: mockItem.id,
            partnerId: mockItem.partnerId,
            productId: mockItem.productId,
            variantId: null,
            serviceAreaId: mockItem.serviceAreaId,
            previousState: null,
            newState: true,
            reason: 'Initial yard stock',
            changedBy: '507f1f77bcf86cd799439011',
            createdAt: '2026-01-01T10:00:00.000Z',
          },
        ],
        pagination: {
          page: 1,
          limit: 50,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      });

    renderAvailabilityPage();
    const historyBtn = await screen.findByRole('button', {
      name: /view history for opc 53 grade cement/i,
    });
    fireEvent.click(historyBtn);

    const retryBtn = await screen.findByRole('button', { name: /retry/i });
    expect(screen.getByText('Forbidden')).toBeInTheDocument();
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(historySpy).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText(/Reason: Initial yard stock/i)).toBeInTheDocument();
    expect(screen.getByText(/Changed by 507f1f77bcf86cd799439011/i)).toBeInTheDocument();
  });

  it('keeps edit modal open with error alert when submission fails', async () => {
    vi.spyOn(availabilityApi, 'setAvailability').mockRejectedValueOnce(
      new ApiError('Lead time rejected by server', 400, 'VALIDATION_ERROR'),
    );

    renderAvailabilityPage();
    const editBtn = await screen.findByRole('button', { name: /edit opc 53 grade cement/i });
    fireEvent.click(editBtn);

    expect(await screen.findByText('Edit Availability Link')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    expect(await screen.findByText('Lead time rejected by server')).toBeInTheDocument();
    expect(screen.getByText('Edit Availability Link')).toBeInTheDocument();
  });
});
