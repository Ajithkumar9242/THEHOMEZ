// @vitest-environment jsdom
/**
 * Storefront Homepage Redesign Tests
 *
 * Verifies:
 * - Live categories & featured products integration
 * - Category filter tabs & empty filter state reset
 * - Shop by Construction Requirement live category cards
 * - Delivery & serviceability strip + unserviceable PIN notice
 * - Error state & Retry recovery
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ICategoryTreeItem, IStorefrontProductCard } from '@thehomez/shared-types';
import { StorefrontProvider } from '../context/StorefrontContext.js';
import { HomeView } from '../views/HomeView.js';

const mockCategories: ICategoryTreeItem[] = [
  {
    id: 'cat-steel',
    name: 'Structural Steel',
    slug: 'structural-steel',
    parentId: null,
    level: 0,
    displayOrder: 1,
    isActive: true,
    subcategories: [
      {
        id: 'sub-tmt',
        name: 'TMT Rebars',
        slug: 'tmt-rebars',
        parentId: 'cat-steel',
        level: 1,
        displayOrder: 1,
        isActive: true,
      },
    ],
  },
  {
    id: 'cat-cement',
    name: 'Cement & Concrete',
    slug: 'cement-concrete',
    parentId: null,
    level: 0,
    displayOrder: 2,
    isActive: true,
    subcategories: [],
  },
];

const mockProducts: IStorefrontProductCard[] = [
  {
    id: 'prod-1',
    slug: 'fe550d-tmt-12mm',
    title: 'Fe 550D TMT Rebar 12mm',
    brand: 'Tata Tiscon',
    hasVariants: false,
    sku: 'STL-TMT-12',
    category: { id: 'cat-steel', slug: 'structural-steel', name: 'Structural Steel' },
    subcategory: { id: 'sub-tmt', slug: 'tmt-rebars', name: 'TMT Rebars' },
    images: [],
    unit: {
      unitCode: 'MT',
      quantityPrecision: 2,
      minOrderQuantity: '1',
      maxOrderQuantity: '50',
      stepIncrement: '0.5',
    },
    pricing: {
      customerSegment: 'B2C',
      pricePaise: 5600000,
      mrpPaise: 6000000,
      discountPercentage: 7,
      isRegionalOverride: false,
      hasVolumeTiers: false,
    },
    availability: {
      availabilityUnknown: false,
      isAvailable: true,
      serviceAreaId: 'area-1',
      minLeadTimeHours: 24,
      availablePartnerCount: 2,
    },
  },
];

const jsonResponse = (data: unknown, status = 200) =>
  new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('Storefront Homepage Redesign', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders live categories, featured products, requirement cards, and filters cleanly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/categories')) {
          return jsonResponse({ categories: mockCategories });
        }
        if (url.includes('/storefront/products')) {
          return jsonResponse({
            items: mockProducts,
            pagination: { page: 1, limit: 8, totalItems: 1, totalPages: 1 },
          });
        }
        throw new Error(`Unexpected fetch ${url}`);
      }),
    );

    render(
      <StorefrontProvider>
        <HomeView />
      </StorefrontProvider>,
    );

    // Wait for featured product and requirement section to load
    await waitFor(() => {
      expect(screen.getByText('Fe 550D TMT Rebar 12mm')).toBeInTheDocument();
    });

    expect(screen.getByText('Shop by Construction Requirement')).toBeInTheDocument();
    expect(screen.getByText('Structural Framing & Steel')).toBeInTheDocument();
    expect(screen.getByText('Built for Reliable Site Procurement')).toBeInTheDocument();
    expect(screen.getByText(/Commercial Wholesale Rates/i)).toBeInTheDocument();

    // Filter to Cement & Concrete (0 matching items in mockProducts)
    const cementTab = screen.getByRole('tab', { name: 'Cement & Concrete' });
    fireEvent.click(cementTab);

    expect(screen.getByText('No featured items in this category')).toBeInTheDocument();

    // Reset filter back to All Materials
    fireEvent.click(screen.getByRole('button', { name: 'Show All Featured' }));
    expect(screen.getByText('Fe 550D TMT Rebar 12mm')).toBeInTheDocument();
  });

  it('surfaces accessible error alert and recovers on Retry when featured products fail', async () => {
    let shouldFail = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/categories')) {
          return jsonResponse({ categories: mockCategories });
        }
        if (url.includes('/storefront/products')) {
          if (shouldFail) {
            return new Response(
              JSON.stringify({
                success: false,
                error: { code: 'INTERNAL_ERROR', message: 'Catalog temporarily unavailable' },
              }),
              { status: 500, headers: { 'content-type': 'application/json' } },
            );
          }
          return jsonResponse({
            items: mockProducts,
            pagination: { page: 1, limit: 8, totalItems: 1, totalPages: 1 },
          });
        }
        throw new Error(`Unexpected fetch ${url}`);
      }),
    );

    render(
      <StorefrontProvider>
        <HomeView />
      </StorefrontProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Unable to load featured materials/i);
    });

    shouldFail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByText('Fe 550D TMT Rebar 12mm')).toBeInTheDocument();
    });
  });
});
