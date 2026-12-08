// @vitest-environment jsdom
/**
 * Hero Carousel, Dark Mode Repair & Failed Cart Migration Retry Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { UserStatus, UserType, type IAuthUser, type ICartSummaryDto } from '@thehomez/shared-types';
import { App } from '../App.js';
import { StorefrontProvider } from '../context/StorefrontContext.js';
import { HeroCarousel } from '../components/home/HeroCarousel.js';
import { GUEST_CART_TOKEN_STORAGE_KEY } from '../api/guest-cart-session.js';

const mockUser: IAuthUser = {
  id: 'cust-retry-1',
  phone: '+919876543210',
  name: 'Builder Test',
  userType: UserType.CUSTOMER,
  status: UserStatus.ACTIVE,
  roles: [],
  permissions: [],
  createdAt: '2026-01-01T00:00:00.000Z',
};

const guestCart: ICartSummaryDto = {
  cartId: 'guest-retry-1',
  ownerType: 'GUEST',
  customerSegment: 'B2C',
  pincode: null,
  localizationState: 'UNLOCALIZED',
  isServiceable: null,
  serviceArea: null,
  version: 1,
  items: [
    {
      itemId: 'item-1',
      productId: 'prod-1',
      variantId: null,
      sku: 'CEM-53',
      title: 'OPC 53 Cement',
      brand: 'UltraTech',
      slug: 'opc-53-cement',
      imageUrl: null,
      variantTitle: null,
      variantAttributes: {},
      unitCode: 'BAG',
      quantityPrecision: 0,
      minOrderQuantity: '10',
      maxOrderQuantity: '500',
      stepIncrement: '5',
      quantity: '10',
      pricingTierApplied: null,
      tierMinQuantity: null,
      unitPricePaise: 38000,
      lineSubtotalPaise: 380000,
      mrpSubtotalPaise: 420000,
      savingsPaise: 40000,
      isServiceAreaOverride: false,
      acknowledgedUnitPricePaise: 38000,
      priceDrift: null,
      isAvailable: true,
      availabilityUnknown: false,
      minLeadTimeHours: 12,
      itemStatus: 'VALID',
      isValidForCheckout: true,
      addedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  totalItemCount: 1,
  validItemCount: 1,
  materialSubtotalPaise: 380000,
  currency: 'INR',
  pricingBasis: 'GST_EXCLUSIVE_NET',
  pricingBasisDisclosure: 'GST_EXCLUSIVE_EXCLUDING_DELIVERY',
  hasBlockingIssues: false,
  hasUnacknowledgedPriceChanges: false,
  isValidForCheckout: true,
  updatedAt: '2026-12-01T00:00:00.000Z',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('HeroCarousel & Cart Migration Resilience', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('supports Next/Prev controls, indicator tabs, and touch swipe on HeroCarousel', async () => {
    render(
      <StorefrontProvider>
        <HeroCarousel />
      </StorefrontProvider>,
    );

    expect(screen.getByText(/Certified Structural Steel &/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Next slide/i }));
    expect(await screen.findByText(/Fresh-Batch Cement,/i)).toBeInTheDocument();

    const thirdTab = screen.getByRole('tab', { name: /Slide 3:/i });
    fireEvent.click(thirdTab);
    expect(await screen.findByText(/Direct Jobsite Delivery,/i)).toBeInTheDocument();

    // Touch swipe left -> slide 4
    const carousel = screen.getByRole('region', { name: /Featured building material divisions/i });
    fireEvent.touchStart(carousel, { touches: [{ clientX: 300 }] });
    fireEvent.touchEnd(carousel, { changedTouches: [{ clientX: 120 }] });
    expect(await screen.findByText(/Plumbing, Electrical &/i)).toBeInTheDocument();

    // Previous button -> slide 3
    fireEvent.click(screen.getByRole('button', { name: /Previous slide/i }));
    expect(await screen.findByText(/Direct Jobsite Delivery,/i)).toBeInTheDocument();
  });

  it('preserves guest cart token on migration failure and succeeds when Retry Merge is clicked', async () => {
    const guestUuid = '22222222-2222-4222-8222-222222222222';
    window.localStorage.setItem(GUEST_CART_TOKEN_STORAGE_KEY, guestUuid);

    let migrateAttempt = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/v1/auth/refresh')) {
        return jsonResponse({ success: false, error: { code: 'NO_SESSION', message: 'Guest' } }, 401);
      }
      if (url.includes('/api/v1/auth/otp/request')) {
        return jsonResponse({
          success: true,
          data: { cooldownSeconds: 60, expiresInSeconds: 300, message: 'Sent' },
        });
      }
      if (url.includes('/api/v1/auth/otp/verify')) {
        return jsonResponse({
          success: true,
          data: {
            user: mockUser,
            tokens: { accessToken: 'auth-jwt-retry', expiresIn: 900, tokenType: 'Bearer' },
          },
        });
      }
      if (url.includes('/api/v1/cart/migrate')) {
        migrateAttempt += 1;
        if (migrateAttempt === 1) {
          return jsonResponse(
            { success: false, error: { code: 'CART_MIGRATE_TEMP', message: 'Temporary error' } },
            500,
          );
        }
        return jsonResponse({
          success: true,
          data: {
            migrated: true,
            alreadyMigrated: false,
            cart: { ...guestCart, ownerType: 'USER' },
          },
        });
      }
      if (url.includes('/api/v1/cart')) {
        return jsonResponse({ success: true, data: guestCart });
      }
      if (url.includes('/api/v1/storefront/') || url.includes('/api/v1/categories')) {
        return jsonResponse({
          success: true,
          data: { items: [], categories: [], total: 0, page: 1, limit: 20, totalPages: 1 },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);
    expect(await screen.findByRole('button', { name: /Shopping Cart \(1 item\)/i })).toBeInTheDocument();

    // Sign in via modal OTP
    fireEvent.click(screen.getByRole('button', { name: /Sign in with phone OTP/i }));
    fireEvent.change(await screen.findByRole('textbox', { name: /Mobile number/i }), {
      target: { value: '9876543210' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    expect(await screen.findByLabelText(/Digit 1 of 6/i)).toBeInTheDocument();
    for (let i = 0; i < 6; i += 1) {
      fireEvent.change(screen.getByLabelText(`Digit ${i + 1} of 6`), {
        target: { value: String(i + 1) },
      });
    }
    fireEvent.click(screen.getByRole('button', { name: /Verify & Continue/i }));
    expect(await screen.findByText(/Signed in to TheHomez/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Storefront/i }));

    // First migration failed -> guest token MUST still be preserved in localStorage
    await waitFor(() => {
      expect(migrateAttempt).toBe(1);
    });
    expect(window.localStorage.getItem(GUEST_CART_TOKEN_STORAGE_KEY)).toBe(guestUuid);

    // Open CartDrawer -> see Retry Merge button and click it
    fireEvent.click(screen.getByRole('button', { name: /Shopping Cart/i }));
    const retryBtn = await screen.findByRole('button', { name: /Retry Merge/i });
    fireEvent.click(retryBtn);

    // Second attempt succeeds -> merged item appears and guest token is cleared
    expect(await screen.findByText('OPC 53 Cement')).toBeInTheDocument();
    await waitFor(() => {
      expect(window.localStorage.getItem(GUEST_CART_TOKEN_STORAGE_KEY)).toBeNull();
    });
  });
});
