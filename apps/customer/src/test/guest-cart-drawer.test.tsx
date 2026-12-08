// @vitest-environment jsdom
/**
 * Guest Cart & Slide-Over Cart Drawer Tests (Phase 2.1)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App } from '../App.js';
import {
  GUEST_CART_TOKEN_STORAGE_KEY,
  getOrCreateGuestCartToken,
  getStoredGuestCartToken,
  isValidGuestCartToken,
} from '../api/guest-cart-session.js';
import { CartClient } from '../api/cart-client.js';
import {
  UserStatus,
  UserType,
  type IAuthUser,
  type ICartItemDto,
  type ICartSummaryDto,
  type IStorefrontCategorySummary,
  type IStorefrontStandaloneProductCard,
} from '@thehomez/shared-types';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeCustomerUser(): IAuthUser {
  return {
    id: 'cust-guest-test-1',
    userType: UserType.CUSTOMER,
    phone: '+919876543210',
    status: UserStatus.ACTIVE,
    roles: [],
    permissions: [],
    createdAt: '2026-04-01T00:00:00.000Z',
    lastLoginAt: '2026-11-12T04:00:00.000Z',
  };
}

const sampleCategories: IStorefrontCategorySummary[] = [
  { id: 'cat-1', slug: 'cement', name: 'Cement & Concrete' },
];

const standaloneBagCard: IStorefrontStandaloneProductCard = {
  id: 'prod-cement',
  slug: 'ultratech-cement-50kg',
  title: 'UltraTech Cement 50kg',
  brand: 'UltraTech',
  hasVariants: false,
  sku: 'CEM-ULT-50',
  category: { id: 'cat-1', slug: 'cement', name: 'Cement & Concrete' },
  subcategory: { id: 'sub-1', slug: 'opc', name: 'OPC' },
  images: ['https://cdn.example.com/cement.jpg'],
  unit: {
    unitCode: 'BAG',
    quantityPrecision: 0,
    minOrderQuantity: '10',
    maxOrderQuantity: '500',
    stepIncrement: '5',
  },
  pricing: {
    customerSegment: 'B2C',
    pricePaise: 38000,
    mrpPaise: 42000,
    discountPercentage: 10,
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

function makeCartItem(overrides: Partial<ICartItemDto> = {}): ICartItemDto {
  return {
    itemId: 'item-cement-1',
    productId: 'prod-cement',
    variantId: null,
    sku: 'CEM-ULT-50',
    title: 'UltraTech Cement 50kg',
    brand: 'UltraTech',
    slug: 'ultratech-cement-50kg',
    imageUrl: 'https://cdn.example.com/cement.jpg',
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
    addedAt: '2026-11-12T10:00:00.000Z',
    ...overrides,
  };
}

function makeCartSummary(overrides: Partial<ICartSummaryDto> = {}): ICartSummaryDto {
  const items = overrides.items ?? [];
  return {
    cartId: 'cart-guest-1',
    ownerType: 'GUEST',
    version: 1,
    customerSegment: 'B2C',
    pincode: '560001',
    localizationState: 'SERVICEABLE',
    isServiceable: true,
    serviceArea: {
      id: 'area-1',
      code: 'BLR-CENTRAL',
      name: 'Bengaluru Central',
      city: 'Bengaluru',
      state: 'Karnataka',
    },
    items,
    totalItemCount: items.length,
    validItemCount: items.filter((i) => i.itemStatus === 'VALID').length,
    materialSubtotalPaise: items.reduce((sum, i) => sum + (i.lineSubtotalPaise ?? 0), 0),
    currency: 'INR',
    pricingBasis: 'GST_EXCLUSIVE_NET',
    pricingBasisDisclosure: 'GST_EXCLUSIVE_EXCLUDING_DELIVERY',
    hasBlockingIssues: items.some((i) => i.itemStatus !== 'VALID'),
    hasUnacknowledgedPriceChanges: false,
    isValidForCheckout: items.length > 0 && items.every((i) => i.itemStatus === 'VALID'),
    updatedAt: '2026-11-12T10:00:00.000Z',
    ...overrides,
  };
}

function mockPublicStorefront(url: string): Response | null {
  if (url.startsWith('/api/v1/categories')) {
    return jsonResponse({ success: true, data: { categories: sampleCategories } });
  }
  if (url.startsWith('/api/v1/storefront/products')) {
    return jsonResponse({
      success: true,
      data: {
        items: [standaloneBagCard],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      },
    });
  }
  return null;
}

describe('Phase 2.1: Guest Cart & Slide-Over Cart Drawer', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('persists a valid UUID v4 guest cart token and rotates on INVALID_CART_TOKEN', async () => {
    window.localStorage.setItem(GUEST_CART_TOKEN_STORAGE_KEY, 'not-a-uuid');
    expect(getStoredGuestCartToken()).toBeNull();

    const firstToken = getOrCreateGuestCartToken();
    expect(isValidGuestCartToken(firstToken)).toBe(true);
    expect(window.localStorage.getItem(GUEST_CART_TOKEN_STORAGE_KEY)).toBe(firstToken);

    const seenTokens: string[] = [];
    let currentToken = firstToken;
    let attempt = 0;

    const client = new CartClient({
      fetchWithAuth: async (_endpoint, init) => {
        attempt += 1;
        const headers = new Headers(init?.headers);
        const sentToken = headers.get('X-Cart-Session-Token') ?? '';
        seenTokens.push(sentToken);
        if (attempt === 1) {
          return jsonResponse(
            { success: false, error: { code: 'INVALID_CART_TOKEN', message: 'Expired token' } },
            400,
          );
        }
        return jsonResponse({ success: true, data: makeCartSummary({ items: [] }) });
      },
      getGuestSessionToken: () => currentToken,
      onInvalidGuestToken: () => {
        currentToken = '11111111-1111-4111-8111-111111111111';
        return currentToken;
      },
    });

    const cart = await client.getCart();
    expect(cart.ownerType).toBe('GUEST');
    expect(seenTokens).toEqual([firstToken, '11111111-1111-4111-8111-111111111111']);
  });

  it('supports guest browse, add to cart, Cart Drawer open/step/remove/close, and page-refresh persistence', async () => {
    let serverCart = makeCartSummary({ items: [] });
    const capturedCartTokens: Array<string | null> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      const headers = new Headers(init?.headers);
      if (url === '/api/v1/auth/refresh') {
        return jsonResponse(
          { success: false, error: { code: 'VALIDATION_ERROR', message: 'Cookie required' } },
          400,
        );
      }
      if (url === '/api/v1/cart/items' && init?.method === 'POST') {
        capturedCartTokens.push(headers.get('X-Cart-Session-Token'));
        serverCart = makeCartSummary({
          version: 2,
          items: [makeCartItem({ quantity: '10', lineSubtotalPaise: 380000 })],
        });
        return jsonResponse({ success: true, data: serverCart });
      }
      if (url.startsWith('/api/v1/cart/items/item-cement-1') && init?.method === 'PATCH') {
        capturedCartTokens.push(headers.get('X-Cart-Session-Token'));
        serverCart = makeCartSummary({
          version: 3,
          items: [makeCartItem({ quantity: '15', lineSubtotalPaise: 570000 })],
        });
        return jsonResponse({ success: true, data: serverCart });
      }
      if (url.startsWith('/api/v1/cart/items/item-cement-1') && init?.method === 'DELETE') {
        capturedCartTokens.push(headers.get('X-Cart-Session-Token'));
        serverCart = makeCartSummary({ version: 4, items: [] });
        return jsonResponse({ success: true, data: serverCart });
      }
      if (url === '/api/v1/cart' && (!init?.method || init.method === 'GET')) {
        capturedCartTokens.push(headers.get('X-Cart-Session-Token'));
        return jsonResponse({ success: true, data: serverCart });
      }
      const pub = mockPublicStorefront(url);
      if (pub) return pub;
      throw new Error(`Unexpected URL: ${url}`);
    });

    const firstRender = render(<App />);

    // Guest adds standalone product from HomeView ProductCard
    const addButtons = await screen.findAllByRole('button', { name: /Add 10 BAG to Cart/i });
    fireEvent.click(addButtons[0]!);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Shopping Cart \(1 item\)/i })).toBeInTheDocument();
    });

    // Open Cart Drawer via Header cart button
    fireEvent.click(screen.getByRole('button', { name: /Shopping Cart \(1 item\)/i }));
    const dialog = await screen.findByRole('dialog', { name: /Shopping Cart/i });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveTextContent('UltraTech Cement 50kg');
    expect(dialog).toHaveTextContent('10 BAG');

    // Update quantity inside Cart Drawer (+5 => 15 BAG)
    fireEvent.click(screen.getByRole('button', { name: /Increase quantity of UltraTech Cement 50kg/i }));
    await waitFor(() => {
      expect(dialog).toHaveTextContent('15 BAG');
    });

    // Close via Escape key
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Shopping Cart/i })).not.toBeInTheDocument();
    });

    // Simulate page refresh while guest token remains in localStorage
    const storedToken = window.localStorage.getItem(GUEST_CART_TOKEN_STORAGE_KEY);
    expect(isValidGuestCartToken(storedToken)).toBe(true);
    firstRender.unmount();

    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Shopping Cart \(1 item\)/i })).toBeInTheDocument();
    });

    // Re-open drawer and remove item
    fireEvent.click(screen.getByRole('button', { name: /Shopping Cart \(1 item\)/i }));
    const reopenedDialog = await screen.findByRole('dialog', { name: /Shopping Cart/i });
    fireEvent.click(screen.getByRole('button', { name: /Remove UltraTech Cement 50kg from cart/i }));
    await waitFor(() => {
      expect(reopenedDialog).toHaveTextContent(/Your cart is empty/i);
    });

    // Close via close button
    fireEvent.click(screen.getByRole('button', { name: /Close cart drawer/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Shopping Cart/i })).not.toBeInTheDocument();
    });

    expect(capturedCartTokens.length).toBeGreaterThanOrEqual(4);
    expect(capturedCartTokens.every((t) => t === storedToken)).toBe(true);
  });

  it('shows Cart Drawer error and retry states, navigates to /cart and /checkout/prepare, and protects checkout for guests', async () => {
    let getAttempts = 0;
    const populatedGuest = makeCartSummary({
      items: [makeCartItem({ quantity: '10', lineSubtotalPaise: 380000 })],
    });

    // Seed stored guest token so CartDrawer loads from GET /api/v1/cart
    window.localStorage.setItem(
      GUEST_CART_TOKEN_STORAGE_KEY,
      '22222222-2222-4222-8222-222222222222',
    );

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url === '/api/v1/auth/refresh') {
        return jsonResponse(
          { success: false, error: { code: 'VALIDATION_ERROR', message: 'Cookie required' } },
          400,
        );
      }
      if (url === '/api/v1/cart' && (!init?.method || init.method === 'GET')) {
        getAttempts += 1;
        if (getAttempts <= 2) {
          return jsonResponse(
            { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: 'Cart service unavailable' } },
            500,
          );
        }
        return jsonResponse({ success: true, data: populatedGuest });
      }
      const pub = mockPublicStorefront(url);
      if (pub) return pub;
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);

    // Open drawer -> initial error state with Retry button
    fireEvent.click(await screen.findByRole('button', { name: /Shopping Cart/i }));
    const dialog = await screen.findByRole('dialog', { name: /Shopping Cart/i });
    expect(await screen.findByText(/Cart service unavailable/i)).toBeInTheDocument();

    // Retry succeeds and shows populated item
    fireEvent.click(screen.getByRole('button', { name: /^Retry$/i }));
    await waitFor(() => {
      expect(dialog).toHaveTextContent('UltraTech Cement 50kg');
    });

    // Backdrop click closes drawer
    const backdrop = dialog.parentElement!;
    fireEvent.click(backdrop);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Shopping Cart/i })).not.toBeInTheDocument();
    });

    // Re-open and click "View Full Cart" -> navigates to /cart
    fireEvent.click(screen.getByRole('button', { name: /Shopping Cart \(1 item\)/i }));
    await screen.findByRole('dialog', { name: /Shopping Cart/i });
    fireEvent.click(screen.getByRole('button', { name: /View Full Cart/i }));
    await waitFor(() => {
      expect(window.location.pathname).toBe('/cart');
    });

    // Re-open drawer and click "Proceed to Checkout" as guest -> /checkout/prepare redirects to /login?redirect=%2Fcheckout%2Fprepare
    fireEvent.click(screen.getByRole('button', { name: /Shopping Cart \(1 item\)/i }));
    await screen.findByRole('dialog', { name: /Shopping Cart/i });
    fireEvent.click(screen.getByRole('button', { name: /^Proceed to Checkout$/i }));
    await waitFor(() => {
      expect(window.location.pathname).toBe('/login');
      expect(window.location.search).toBe('?redirect=%2Fcheckout%2Fprepare');
    });
  });

  it('migrates guest cart into authenticated user cart on OTP login and clears guest token after merge', async () => {
    window.history.replaceState(null, '', '/cart');
    const user = makeCustomerUser();
    const guestCart = makeCartSummary({
      cartId: 'cart-guest-only',
      ownerType: 'GUEST',
      items: [makeCartItem({ title: 'Guest Cement Bag' })],
    });
    const mergedCart = makeCartSummary({
      cartId: 'cart-user-only',
      ownerType: 'USER',
      items: [
        makeCartItem({ itemId: 'item-auth-1', title: 'Authenticated Steel Bar' }),
        makeCartItem({ itemId: 'item-merged-guest', title: 'Guest Cement Bag' }),
      ],
    });

    let authenticated = false;
    const authCartHeaders: Array<string | null> = [];
    let migrateCalled = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      const headers = new Headers(init?.headers);
      if (url === '/api/v1/auth/refresh') {
        if (!authenticated) {
          return jsonResponse(
            { success: false, error: { code: 'VALIDATION_ERROR', message: 'Cookie required' } },
            400,
          );
        }
        return jsonResponse({
          success: true,
          data: { tokens: { accessToken: 'auth-jwt', expiresIn: 900, tokenType: 'Bearer' } },
        });
      }
      if (url === '/api/v1/auth/otp/request') {
        return jsonResponse({
          success: true,
          data: { cooldownSeconds: 60, expiresInSeconds: 300, message: 'Sent' },
        });
      }
      if (url === '/api/v1/auth/otp/verify') {
        authenticated = true;
        return jsonResponse({
          success: true,
          data: {
            tokens: { accessToken: 'auth-jwt', expiresIn: 900, tokenType: 'Bearer' },
            user,
          },
        });
      }
      if (url === '/api/v1/cart/migrate') {
        migrateCalled = true;
        authCartHeaders.push(headers.get('X-Cart-Session-Token'));
        return jsonResponse({
          success: true,
          data: {
            migrated: true,
            alreadyMigrated: false,
            cart: mergedCart,
          },
        });
      }
      if (url === '/api/v1/cart') {
        if (headers.get('Authorization')) {
          authCartHeaders.push(headers.get('X-Cart-Session-Token'));
          return jsonResponse({ success: true, data: mergedCart });
        }
        return jsonResponse({ success: true, data: guestCart });
      }
      const pub = mockPublicStorefront(url);
      if (pub) return pub;
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);

    // Guest sees guest cart on /cart
    expect(await screen.findByText('Guest Cement Bag')).toBeInTheDocument();

    // Sign in via Header modal
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));
    fireEvent.change(screen.getByRole('textbox', { name: /Mobile number/i }), {
      target: { value: '9876543210' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
    expect(await screen.findByLabelText(/Digit 1 of 6/i)).toBeInTheDocument();
    for (let i = 0; i < 6; i++) {
      fireEvent.change(screen.getByLabelText(`Digit ${i + 1} of 6`), {
        target: { value: String(i + 1) },
      });
    }
    fireEvent.click(screen.getByRole('button', { name: /Verify & Continue/i }));

    // Authenticated user sees both their existing cart item and migrated guest item
    expect(await screen.findByText('Authenticated Steel Bar')).toBeInTheDocument();
    expect(screen.getByText('Guest Cement Bag')).toBeInTheDocument();
    expect(migrateCalled).toBe(true);
    expect(getStoredGuestCartToken()).toBeNull();
    expect(authCartHeaders.every((token) => token === null)).toBe(true);
  });
});
