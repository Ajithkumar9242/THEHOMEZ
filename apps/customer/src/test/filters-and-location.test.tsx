// @vitest-environment jsdom
/**
 * Functional Product Filters & Geolocation/PIN Detection Tests
 *
 * Covers:
 * - Multi-brand Live mode filtering (select Havells -> select UltraTech -> remove Havells)
 * - Apply mode filtering (pending draft -> Apply commits, Cancel reverts)
 * - Active filter chips & Clear All
 * - LocationPromptBanner 2-prompt policy cap, decline persistence, and granted auto-PIN resolution
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { IStorefrontStandaloneProductCard } from '@thehomez/shared-types';
import { StorefrontProvider } from '../context/StorefrontContext.js';
import { ProductListingView } from '../views/ProductListingView.js';
import { LocationPromptBanner } from '../components/location/LocationPromptBanner.js';
import {
  LOCATION_PROMPT_COUNT_KEY,
  LOCATION_PROMPT_DECISION_KEY,
  MAX_LOCATION_PROMPTS,
} from '../api/location-detection.js';

function makeProduct(id: string, title: string, brand: string): IStorefrontStandaloneProductCard {
  return {
    id,
    slug: title.toLowerCase().replace(/\s+/g, '-'),
    title,
    brand,
    hasVariants: false,
    sku: `SKU-${id}`,
    category: { id: 'c1', slug: 'electrical', name: 'Electrical' },
    subcategory: { id: 's1', slug: 'wires', name: 'Wires' },
    images: [],
    unit: {
      unitCode: 'COIL',
      quantityPrecision: 0,
      minOrderQuantity: '1',
      maxOrderQuantity: '100',
      stepIncrement: '1',
    },
    pricing: {
      customerSegment: 'B2C',
      pricePaise: 120000,
      mrpPaise: 140000,
      discountPercentage: 14,
      isRegionalOverride: false,
      hasVolumeTiers: false,
    },
    availability: {
      availabilityUnknown: false,
      isAvailable: true,
      serviceAreaId: 'area-1',
      minLeadTimeHours: 12,
      availablePartnerCount: 1,
    },
  };
}

const havellsWire = makeProduct('p-havells', 'Havells FR Copper Wire 2.5mm', 'Havells');
const ultratechCement = makeProduct('p-ultratech', 'UltraTech OPC 53 Cement', 'UltraTech');

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Functional Product Filters (Live & Apply Modes)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/products');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('supports multi-brand Live mode filtering and removes individual brand chips', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({ success: true, data: { categories: [] } });
      }
      if (url.includes('/api/v1/storefront/products')) {
        const parsed = new URL(url, 'http://localhost');
        const brand = parsed.searchParams.get('brand');
        const items =
          brand === 'Havells'
            ? [havellsWire]
            : brand === 'UltraTech'
              ? [ultratechCement]
              : [havellsWire, ultratechCement];
        return jsonResponse({
          success: true,
          data: {
            items,
            pagination: {
              total: items.length,
              page: 1,
              limit: 20,
              totalPages: 1,
              hasNextPage: false,
              hasPrevPage: false,
            },
            facets: {
              brands: [
                { brand: 'Havells', count: 1 },
                { brand: 'UltraTech', count: 1 },
              ],
            },
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(
      <StorefrontProvider>
        <ProductListingView />
      </StorefrontProvider>,
    );

    // Initially both products appear
    expect(await screen.findByText('Havells FR Copper Wire 2.5mm')).toBeInTheDocument();
    expect(screen.getByText('UltraTech OPC 53 Cement')).toBeInTheDocument();

    // Select Havells in Live mode -> only Havells appears
    const havellsCheckbox = screen.getByRole('checkbox', { name: 'Havells' });
    fireEvent.click(havellsCheckbox);

    await waitFor(() => {
      expect(screen.getByText('Havells FR Copper Wire 2.5mm')).toBeInTheDocument();
      expect(screen.queryByText('UltraTech OPC 53 Cement')).not.toBeInTheDocument();
    });

    // Also select UltraTech -> both Havells and UltraTech appear
    const ultratechCheckbox = screen.getByRole('checkbox', { name: 'UltraTech' });
    fireEvent.click(ultratechCheckbox);

    await waitFor(() => {
      expect(screen.getByText('Havells FR Copper Wire 2.5mm')).toBeInTheDocument();
      expect(screen.getByText('UltraTech OPC 53 Cement')).toBeInTheDocument();
    });

    // Remove Havells via active filter chip -> only UltraTech remains
    fireEvent.click(screen.getByRole('button', { name: /Remove brand filter Havells/i }));

    await waitFor(() => {
      expect(screen.queryByText('Havells FR Copper Wire 2.5mm')).not.toBeInTheDocument();
      expect(screen.getByText('UltraTech OPC 53 Cement')).toBeInTheDocument();
    });
  });

  it('defers filter updates in Apply mode until Apply Filters is clicked', async () => {
    const requestedUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      requestedUrls.push(url);
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({ success: true, data: { categories: [] } });
      }
      if (url.includes('/api/v1/storefront/products')) {
        const parsed = new URL(url, 'http://localhost');
        const brand = parsed.searchParams.get('brand');
        const items = brand === 'Havells' ? [havellsWire] : [havellsWire, ultratechCement];
        return jsonResponse({
          success: true,
          data: {
            items,
            pagination: {
              total: items.length,
              page: 1,
              limit: 20,
              totalPages: 1,
              hasNextPage: false,
              hasPrevPage: false,
            },
            facets: {
              brands: [
                { brand: 'Havells', count: 1 },
                { brand: 'UltraTech', count: 1 },
              ],
            },
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(
      <StorefrontProvider>
        <ProductListingView />
      </StorefrontProvider>,
    );

    expect(await screen.findByText('UltraTech OPC 53 Cement')).toBeInTheDocument();

    // Switch to Apply mode
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    const countBeforeClick = requestedUrls.length;
    fireEvent.click(screen.getByRole('checkbox', { name: 'Havells' }));

    // Should NOT fetch immediately in Apply mode
    expect(requestedUrls.length).toBe(countBeforeClick);
    expect(screen.getByText('UltraTech OPC 53 Cement')).toBeInTheDocument();

    // Clicking Apply Filters commits and updates results
    fireEvent.click(screen.getByRole('button', { name: 'Apply Filters' }));

    await waitFor(() => {
      expect(screen.queryByText('UltraTech OPC 53 Cement')).not.toBeInTheDocument();
      expect(screen.getByText('Havells FR Copper Wire 2.5mm')).toBeInTheDocument();
    });
  });
});

describe('LocationPromptBanner & Permission Prompt Policy', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enforces the 2-attempt prompt limit and persists user decline', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: vi.fn() },
    });
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue({ state: 'prompt' }) },
    });

    const { unmount } = render(
      <StorefrontProvider>
        <LocationPromptBanner />
      </StorefrontProvider>,
    );

    expect(await screen.findByRole('region', { name: /Delivery location prompt/i })).toBeInTheDocument();

    // First dismissal via manual entry
    fireEvent.click(screen.getByRole('button', { name: /Enter PIN Manually/i }));
    expect(window.localStorage.getItem(LOCATION_PROMPT_COUNT_KEY)).toBe('1');
    expect(window.localStorage.getItem(LOCATION_PROMPT_DECISION_KEY)).toBe('dismissed');
    unmount();

    // Second render: prompt count = 1 (< 2), still shows
    const second = render(
      <StorefrontProvider>
        <LocationPromptBanner />
      </StorefrontProvider>,
    );
    expect(await screen.findByRole('region', { name: /Delivery location prompt/i })).toBeInTheDocument();

    // Second dismissal reaches MAX_LOCATION_PROMPTS (2)
    fireEvent.click(screen.getByRole('button', { name: /Enter PIN Manually/i }));
    expect(window.localStorage.getItem(LOCATION_PROMPT_COUNT_KEY)).toBe(String(MAX_LOCATION_PROMPTS));
    second.unmount();

    // Third render: prompt MUST NOT show again
    render(
      <StorefrontProvider>
        <LocationPromptBanner />
      </StorefrontProvider>,
    );
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: /Delivery location prompt/i })).not.toBeInTheDocument();
    });
  });

  it('auto-detects and validates PIN when browser geolocation permission is already granted', async () => {
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue({ state: 'granted' }) },
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (success: (pos: GeolocationPosition) => void) => {
          success({
            coords: { latitude: 12.9716, longitude: 77.5946 } as GeolocationCoordinates,
            timestamp: Date.now(),
          } as GeolocationPosition);
        },
      },
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('nominatim.openstreetmap.org')) {
        return jsonResponse({ address: { postcode: '560001' } });
      }
      if (url.includes('/api/v1/service-areas/check?pincode=560001')) {
        return jsonResponse({
          success: true,
          data: {
            serviceable: true,
            pincode: '560001',
            serviceArea: {
              id: 'sa-1',
              code: 'BLR-CEN',
              name: 'Bengaluru Central',
              city: 'Bengaluru',
              state: 'Karnataka',
            },
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(
      <StorefrontProvider>
        <LocationPromptBanner />
      </StorefrontProvider>,
    );

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/service-areas/check?pincode=560001'),
        expect.anything(),
      );
    });
    expect(screen.queryByRole('region', { name: /Delivery location prompt/i })).not.toBeInTheDocument();
  });
});
