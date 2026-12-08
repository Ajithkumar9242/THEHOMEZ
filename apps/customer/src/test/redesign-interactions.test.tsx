// @vitest-environment jsdom
/**
 * GIVA-Inspired Customer App Redesign Verification Tests
 *
 * Covers:
 * - Mobile navigation drawer open & Escape close
 * - ProductCard secondary image hover preview
 * - ProductDetailView multi-image gallery thumbnail selection
 * - Search input clear button in Header
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { IStorefrontStandaloneProductCard } from '@thehomez/shared-types';
import { StorefrontProvider } from '../context/StorefrontContext.js';
import { Header } from '../components/layout/Header.js';
import { ProductCard } from '../components/catalog/ProductCard.js';
import { ProductDetailView } from '../views/ProductDetailView.js';

const multiImageProduct: IStorefrontStandaloneProductCard = {
  id: 'prod-gallery-1',
  slug: 'tata-tiscon-rebar-12mm',
  title: 'Tata Tiscon 550SD Rebar 12mm',
  brand: 'Tata Tiscon',
  hasVariants: false,
  sku: 'STL-TIS-12',
  category: { id: 'cat-steel', slug: 'structural-steel', name: 'Structural Steel' },
  subcategory: { id: 'sub-tmt', slug: 'tmt-rebar', name: 'TMT Rebar' },
  images: ['https://cdn.example.com/rebar-1.jpg', 'https://cdn.example.com/rebar-2.jpg'],
  unit: {
    unitCode: 'KG',
    quantityPrecision: 0,
    minOrderQuantity: '50',
    maxOrderQuantity: '5000',
    stepIncrement: '10',
  },
  pricing: {
    customerSegment: 'B2C',
    pricePaise: 6250,
    mrpPaise: 6800,
    discountPercentage: 8,
    isRegionalOverride: false,
    hasVolumeTiers: false,
  },
  availability: {
    availabilityUnknown: false,
    isAvailable: true,
    serviceAreaId: 'area-1',
    minLeadTimeHours: 12,
    availablePartnerCount: 2,
  },
};

describe('Customer App GIVA-Inspired Redesign Interactions', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens and closes mobile navigation drawer via Escape and supports search clear button', async () => {
    render(
      <StorefrontProvider>
        <Header />
      </StorefrontProvider>,
    );

    const searchInput = screen.getByRole('searchbox', { name: /Search materials/i });
    fireEvent.change(searchInput, { target: { value: 'cement' } });
    const clearBtn = screen.getByRole('button', { name: /Clear search/i });
    fireEvent.click(clearBtn);
    expect(searchInput).toHaveValue('');

    const menuTrigger = screen.getByRole('button', { name: /Open navigation menu/i });
    fireEvent.click(menuTrigger);
    expect(await screen.findByRole('dialog', { name: /Storefront Menu/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Storefront Menu/i })).not.toBeInTheDocument();
    });
  });

  it('swaps ProductCard image on hover when secondary image is available', () => {
    render(
      <StorefrontProvider>
        <ProductCard product={multiImageProduct} />
      </StorefrontProvider>,
    );

    const img = screen.getByRole('img', { name: /Tata Tiscon 550SD Rebar 12mm/i });
    expect(img).toHaveAttribute('src', 'https://cdn.example.com/rebar-1.jpg');

    const card = img.closest('article')!;
    fireEvent.mouseEnter(card);
    expect(img).toHaveAttribute('src', 'https://cdn.example.com/rebar-2.jpg');

    fireEvent.mouseLeave(card);
    expect(img).toHaveAttribute('src', 'https://cdn.example.com/rebar-1.jpg');
  });

  it('switches ProductDetailView main image when gallery thumbnails are clicked', async () => {
    window.history.replaceState(null, '', '/products/tata-tiscon-rebar-12mm');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            product: {
              ...multiImageProduct,
              description: 'Primary Fe 550SD structural rebar.',
              specifications: { Grade: 'Fe 550SD' },
            },
            variants: [],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <StorefrontProvider>
        <ProductDetailView />
      </StorefrontProvider>,
    );

    const mainImg = await screen.findByRole('img', { name: /Tata Tiscon 550SD Rebar 12mm/i });
    expect(mainImg).toHaveAttribute('src', 'https://cdn.example.com/rebar-1.jpg');

    const thumb2 = screen.getByRole('button', { name: /View image 2 of 2/i });
    fireEvent.click(thumb2);
    expect(mainImg).toHaveAttribute('src', 'https://cdn.example.com/rebar-2.jpg');
    expect(thumb2).toHaveAttribute('aria-pressed', 'true');
  });
});
