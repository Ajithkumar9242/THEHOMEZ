import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  UserStatus,
  UserType,
  type IAuthUser,
  type ICartSummaryDto,
} from '@thehomez/shared-types';
import { App } from '../App.js';
import { CUSTOMER_THEME_STORAGE_KEY } from '../context/ThemeContext.js';
import { GUEST_CART_TOKEN_STORAGE_KEY } from '../api/guest-cart-session.js';

const mockUser: IAuthUser = {
  id: 'cust-theme-1',
  phone: '+919876543210',
  name: 'Arjun Builder',
  userType: UserType.CUSTOMER,
  status: UserStatus.ACTIVE,
  roles: [],
  permissions: [],
  createdAt: '2026-01-01T00:00:00.000Z',
};

const guestCartWithItems: ICartSummaryDto = {
  id: 'guest-cart-1',
  ownerType: 'GUEST',
  customerSegment: 'B2C',
  pincode: '560001',
  version: 1,
  items: [
    {
      itemId: 'item-1',
      id: 'item-1',
      productId: 'prod-1',
      sku: 'CEM-53',
      title: 'OPC 53 Cement',
      brand: 'UltraTech',
      slug: 'opc-53-cement',
      unitCode: 'BAG',
      quantityPrecision: 0,
      minOrderQuantity: '5',
      maxOrderQuantity: '500',
      stepIncrement: '5',
      quantity: '10',
      unitPricePaise: 38000,
      lineSubtotalPaise: 380000,
      isAvailable: true,
      itemStatus: 'VALID',
      priceDrift: null,
    },
  ],
  itemCount: 1,
  totalItemCount: 1,
  materialSubtotalPaise: 380000,
  estimatedTotalPaise: 380000,
  currency: 'INR',
  hasUnavailableItems: false,
  hasPriceChanges: false,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
} as unknown as ICartSummaryDto;

const authCartEmpty: ICartSummaryDto = {
  ...guestCartWithItems,
  id: 'auth-cart-1',
  ownerType: 'CUSTOMER',
  items: [],
  itemCount: 0,
  totalItemCount: 0,
  materialSubtotalPaise: 0,
  estimatedTotalPaise: 0,
} as unknown as ICartSummaryDto;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Customer App UI/UX Modernisation: Themes, Mobile Nav & Cart Transition', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('respects system dark preference on first visit and persists ThemeToggle changes', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/v1/auth/refresh')) {
        return jsonResponse({ success: false, error: { code: 'NO_SESSION', message: 'Guest' } }, 401);
      }
      if (url.includes('/api/v1/storefront/')) {
        return jsonResponse({ success: true, data: { items: [], total: 0, page: 1, limit: 20, totalPages: 1 } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    });

    const toggle = await screen.findByRole('button', { name: /Switch to light theme/i });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(toggle);

    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(window.localStorage.getItem(CUSTOMER_THEME_STORAGE_KEY)).toBe('light');
    expect(screen.getByRole('button', { name: /Switch to dark theme/i })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('renders mobile bottom navigation and migrates guest cart into account cart on login', async () => {
    const validGuestUuid = '11111111-1111-4111-8111-111111111111';
    window.localStorage.setItem(GUEST_CART_TOKEN_STORAGE_KEY, validGuestUuid);

    const mergedAuthCart: ICartSummaryDto = {
      ...guestCartWithItems,
      id: 'auth-cart-1',
      ownerType: 'USER',
    } as unknown as ICartSummaryDto;

    let isSignedIn = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      const headers = new Headers(init?.headers);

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
        isSignedIn = true;
        return jsonResponse({
          success: true,
          data: {
            user: mockUser,
            tokens: { accessToken: 'auth-jwt-1', expiresIn: 900, tokenType: 'Bearer' },
          },
        });
      }
      if (url.includes('/api/v1/cart/migrate')) {
        expect(headers.get('X-Cart-Session-Token')).toBeNull();
        return jsonResponse({
          success: true,
          data: {
            migrated: true,
            alreadyMigrated: false,
            cart: mergedAuthCart,
          },
        });
      }
      if (url.includes('/api/v1/cart')) {
        if (!isSignedIn) {
          expect(headers.get('X-Cart-Session-Token')).toBe(validGuestUuid);
          return jsonResponse({ success: true, data: guestCartWithItems });
        }
        expect(headers.get('X-Cart-Session-Token')).toBeNull();
        return jsonResponse({ success: true, data: authCartEmpty });
      }
      if (url.includes('/api/v1/storefront/')) {
        return jsonResponse({ success: true, data: { items: [], total: 0, page: 1, limit: 20, totalPages: 1 } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(<App />);

    // Mobile bottom navigation landmark is present
    const mobileNav = screen.getByRole('navigation', { name: /Mobile bottom navigation/i });
    expect(mobileNav).toBeInTheDocument();

    // Guest cart hydrates with 1 item
    expect(
      await screen.findByRole('button', { name: /Shopping Cart \(1 item\)/i }),
    ).toBeInTheDocument();

    // Sign in via modal OTP
    fireEvent.click(screen.getByRole('button', { name: /Sign in with phone OTP/i }));
    fireEvent.change(await screen.findByRole('textbox', { name: /Mobile number/i }), {
      target: { value: '9876543210' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    expect(await screen.findByLabelText(/Digit 1 of 6/i)).toBeInTheDocument();
    for (let idx = 0; idx < 6; idx += 1) {
      fireEvent.change(screen.getByLabelText(`Digit ${idx + 1} of 6`), {
        target: { value: String(idx + 1) },
      });
    }
    fireEvent.click(screen.getByRole('button', { name: /Verify & Continue/i }));
    expect(await screen.findByText(/Signed in to TheHomez/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Storefront/i }));

    // Guest cart token is cleared only after confirmed migration and CartDrawer shows merged notice
    await waitFor(() => {
      expect(window.localStorage.getItem(GUEST_CART_TOKEN_STORAGE_KEY)).toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: /Shopping Cart/i }));
    expect(
      await screen.findByText(/Your guest cart items have been merged into your account cart/i),
    ).toBeInTheDocument();
  });
});
