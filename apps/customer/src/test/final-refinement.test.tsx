// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ICategoryTreeItem } from '@thehomez/shared-types';
import { StorefrontProvider, useStorefront } from '../context/StorefrontContext.js';
import * as AuthUiContextModule from '../components/auth/AuthUiContext.js';
import { Header } from '../components/layout/Header.js';
import { CategorySidebar } from '../components/layout/CategorySidebar.js';
import { LocationPromptBanner } from '../components/location/LocationPromptBanner.js';

const sampleCategories: ICategoryTreeItem[] = [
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
];

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('Final Customer App Refinement: Sidebar, Simplified Header & Persistent PIN', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
  });

  afterEach(() => {
    document.body.style.overflow = '';
    vi.restoreAllMocks();
  });

  it('persists guest PIN in localStorage across refresh and reconciles with customer profile on login', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/storefront/serviceability')) {
        const pin = new URLSearchParams(url.split('?')[1] ?? '').get('pincode') ?? '560037';
        return json({
          pincode: pin,
          serviceable: true,
          serviceArea: { id: 'area-1', code: 'BLR-E', name: 'Bengaluru East', city: 'Bengaluru', state: 'Karnataka' },
        });
      }
      if (url.includes('/categories')) {
        return json(sampleCategories);
      }
      throw new Error(`Unexpected fetch ${init?.method ?? 'GET'} ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const PinProbe: React.FC = () => {
      const { pincode, setPincodeResult } = useStorefront();
      return (
        <div>
          <span data-testid="pin-value">{pincode ?? 'none'}</span>
          <button
            type="button"
            onClick={() =>
              setPincodeResult('560037', true, {
                id: 'area-1',
                code: 'BLR-E',
                name: 'Bengaluru East',
                city: 'Bengaluru',
                state: 'Karnataka',
              })
            }
          >
            Set Guest PIN
          </button>
        </div>
      );
    };

    const first = render(
      <StorefrontProvider>
        <LocationPromptBanner />
        <PinProbe />
      </StorefrontProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Set Guest PIN' }));
    expect(screen.getByTestId('pin-value')).toHaveTextContent('560037');
    expect(window.localStorage.getItem('thehomez.customer.deliveryPincode')).toBe('560037');
    first.unmount();

    // Simulate page refresh as guest: PIN restores immediately and prompt banner stays hidden
    render(
      <StorefrontProvider>
        <LocationPromptBanner />
        <PinProbe />
      </StorefrontProvider>,
    );
    expect(screen.getByTestId('pin-value')).toHaveTextContent('560037');
    expect(screen.queryByText(/Detect My Location/i)).not.toBeInTheDocument();
  });

  it('gives saved account preferredPincode precedence on login without silently overwriting it', async () => {
    window.localStorage.setItem('thehomez.customer.deliveryPincode', '560037');
    const authorizedFetch = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === '/customer/profile' && (!init?.method || init.method === 'GET')) {
        return json({
          name: 'Builder',
          phone: '+919876543210',
          email: null,
          preferredPincode: '560001',
          status: 'ACTIVE',
          customerSegment: 'B2C',
          lastLoginAt: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        });
      }
      if (path === '/customer/profile' && init?.method === 'PATCH') {
        const body = JSON.parse(init.body as string) as { preferredPincode?: string };
        return json({
          name: 'Builder',
          phone: '+919876543210',
          email: null,
          preferredPincode: body.preferredPincode ?? null,
          status: 'ACTIVE',
          customerSegment: 'B2C',
          lastLoginAt: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        });
      }
      if (path.includes('/storefront/serviceability')) {
        return json({
          pincode: '560001',
          serviceable: true,
          serviceArea: { id: 'area-2', code: 'BLR-C', name: 'Bengaluru Central', city: 'Bengaluru', state: 'Karnataka' },
        });
      }
      return json({});
    });

    const PinProbe: React.FC = () => {
      const { pincode, setPincodeResult } = useStorefront();
      return (
        <div>
          <span data-testid="pin-value">{pincode ?? 'none'}</span>
          <button type="button" onClick={() => setPincodeResult('560100', true)}>
            Change PIN
          </button>
        </div>
      );
    };

    vi.spyOn(AuthUiContextModule, 'useOptionalAuthContext').mockReturnValue({
      user: { id: 'user-1', phone: '+919876543210', roles: [] } as never,
      isAuthenticated: true,
      isInitializing: false,
      isLoading: false,
      isAuthModalOpen: false,
      authError: null,
      openAuthModal: vi.fn(),
      closeAuthModal: vi.fn(),
      requestOtp: vi.fn(),
      verifyOtp: vi.fn(),
      logout: vi.fn(),
      clearError: vi.fn(),
      authorizedFetch,
    } as never);

    render(
      <StorefrontProvider>
        <PinProbe />
      </StorefrontProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('pin-value')).toHaveTextContent('560001'));
    expect(window.localStorage.getItem('thehomez.customer.deliveryPincode')).toBe('560001');

    // Explicit PIN change persists back to customer profile
    fireEvent.click(screen.getByRole('button', { name: 'Change PIN' }));
    expect(screen.getByTestId('pin-value')).toHaveTextContent('560100');
    await waitFor(() =>
      expect(authorizedFetch).toHaveBeenCalledWith(
        '/customer/profile',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ preferredPincode: '560100' }),
        }),
      ),
    );
  });

  it('renders CategorySidebar with expandable subcategories, collapse control, mobile drawer, and simplified Header profile dropdown', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/categories')) {
          return json(sampleCategories);
        }
        return json({});
      }),
    );

    const onCloseMobile = vi.fn();
    const logoutMock = vi.fn(async () => undefined);

    vi.spyOn(AuthUiContextModule, 'useOptionalAuthContext').mockReturnValue({
      user: { id: 'user-1', phone: '+919876543210', roles: [] } as never,
      isAuthenticated: true,
      isInitializing: false,
      isLoading: false,
      isAuthModalOpen: false,
      authError: null,
      openAuthModal: vi.fn(),
      closeAuthModal: vi.fn(),
      requestOtp: vi.fn(),
      verifyOtp: vi.fn(),
      logout: logoutMock,
      clearError: vi.fn(),
      authorizedFetch: vi.fn(async (path: string) => {
        if (path.includes('/categories')) return json(sampleCategories);
        return json({ phone: '+919876543210' });
      }),
    } as never);

    render(
      <StorefrontProvider>
        <Header onOpenCategoryDrawer={vi.fn()} isCategoryDrawerOpen={false} />
        <CategorySidebar mobileOpen={true} onCloseMobile={onCloseMobile} />
      </StorefrontProvider>,
    );

    // Simplified Header: no TRADE DISPATCH announcement banner, separate Cart + Profile dropdown
    expect(screen.queryByText('TRADE DISPATCH')).not.toBeInTheDocument();
    expect(screen.getByText('TRADE')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Shopping Cart' })).toBeInTheDocument();

    const profileTrigger = screen.getByRole('button', { name: /My Account/i });
    fireEvent.click(profileTrigger);
    expect(await screen.findByRole('menuitem', { name: /My Profile/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /My Orders/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Saved Addresses/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Sign Out/i })).toBeInTheDocument();

    // Expand Structural Steel subcategories in sidebar
    const expandBtns = await screen.findAllByRole('button', { name: /Toggle Structural Steel subcategories/i });
    fireEvent.click(expandBtns[0]!);
    expect((await screen.findAllByRole('button', { name: 'TMT Rebars' })).length).toBeGreaterThan(0);

    // Background scroll locked while mobile drawer is open, Escape closes it
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCloseMobile).toHaveBeenCalled();
  });
});
