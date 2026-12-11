/**
 * TheHomez Storefront Context & State Management
 *
 * Provides reactive access to:
 * - Tri-state delivery location context (Unlocalized / Serviceable / Unserviceable)
 * - Customer commercial segment derived from verified AuthContext identity (B2C vs. B2B)
 * - Navigation routing state (Home / PLP / PDP / Search / Login / Account)
 * - Location selection modal control
 */

import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import { STOREFRONT_SORT_OPTIONS } from '@thehomez/shared-types';
import type {
  StorefrontCustomerSegment,
  IStorefrontProductQuery,
  StorefrontSortOption,
} from '@thehomez/shared-types';
import { StorefrontClient } from '../api/storefront-client.js';
import { ProfileClient } from '../api/profile-client.js';
import { useOptionalAuthContext } from '../components/auth/AuthUiContext.js';
import {
  ACCOUNT_ROUTE_PATH,
  ADDRESSES_ROUTE_PATH,
  CART_ROUTE_PATH,
  CHECKOUT_PREPARE_ROUTE_PATH,
  LOGIN_ROUTE_PATH,
  ORDERS_ROUTE_PATH,
  buildLoginRedirectUrl,
  buildOrderDetailPath,
  sanitizeRedirectPath,
} from '../routing/redirect-utils.js';

export interface ServiceAreaSummary {
  id: string;
  code: string;
  name: string;
  city: string;
  state: string;
}

export type ViewType =
  | 'home'
  | 'plp'
  | 'pdp'
  | 'login'
  | 'account'
  | 'addresses'
  | 'orders'
  | 'order-detail'
  | 'cart'
  | 'checkout';

export interface ParsedRoute {
  view: ViewType;
  productSlug: string | null;
  orderNumber?: string | null;
  searchQuery: string;
  filters: IStorefrontProductQuery;
}

function parseNonNegativeInteger(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

function parseDiscoveryFilters(params: URLSearchParams): IStorefrontProductQuery {
  const category = params.get('category') || undefined;
  const subcategory = params.get('subcategory') || undefined;
  const brand = params.get('brand') || undefined;
  const sortParam = params.get('sort');
  const sort = STOREFRONT_SORT_OPTIONS.includes(sortParam as StorefrontSortOption)
    ? (sortParam as StorefrontSortOption)
    : undefined;
  const page = parseNonNegativeInteger(params.get('page'));
  const minPricePaise = parseNonNegativeInteger(params.get('minPricePaise'));
  const maxPricePaise = parseNonNegativeInteger(params.get('maxPricePaise'));
  const hasValidPriceRange =
    minPricePaise === undefined ||
    maxPricePaise === undefined ||
    maxPricePaise >= minPricePaise;

  return {
    ...(category ? { category } : {}),
    ...(subcategory ? { subcategory } : {}),
    ...(brand ? { brand } : {}),
    ...(sort ? { sort } : {}),
    ...(params.get('inStockOnly') === 'true' ? { inStockOnly: true } : {}),
    ...(hasValidPriceRange && minPricePaise !== undefined ? { minPricePaise } : {}),
    ...(hasValidPriceRange && maxPricePaise !== undefined ? { maxPricePaise } : {}),
    page: page && page > 0 ? page : 1,
  };
}

/**
 * Parses the browser location (pathname and search query string) into structured storefront routing state.
 * Gracefully defaults to 'home' for unrecognized or invalid paths.
 */
export function parseLocationToRoute(pathname: string, search: string): ParsedRoute {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);

  // 0. Customer Authentication & Protected Account Routes
  if (cleanPath === LOGIN_ROUTE_PATH) {
    return {
      view: 'login',
      productSlug: null,
      searchQuery: '',
      filters: {},
    };
  }

  if (cleanPath === CART_ROUTE_PATH) {
    return {
      view: 'cart',
      productSlug: null,
      searchQuery: '',
      filters: {},
    };
  }
  if (cleanPath === CHECKOUT_PREPARE_ROUTE_PATH) {
    return { view: 'checkout', productSlug: null, searchQuery: '', filters: {} };
  }

  const orderDetailMatch = cleanPath.match(/^\/account\/orders\/([^/]+)$/);
  if (orderDetailMatch && orderDetailMatch[1]) {
    return {
      view: 'order-detail',
      productSlug: null,
      orderNumber: decodeURIComponent(orderDetailMatch[1]),
      searchQuery: '',
      filters: {},
    };
  }

  if (cleanPath === ORDERS_ROUTE_PATH || cleanPath === '/orders') {
    return {
      view: 'orders',
      productSlug: null,
      orderNumber: null,
      searchQuery: '',
      filters: {},
    };
  }

  if (cleanPath === ADDRESSES_ROUTE_PATH || cleanPath === '/addresses') {
    return {
      view: 'addresses',
      productSlug: null,
      searchQuery: '',
      filters: {},
    };
  }

  if (cleanPath === ACCOUNT_ROUTE_PATH || cleanPath === '/profile') {
    return {
      view: 'account',
      productSlug: null,
      searchQuery: '',
      filters: {},
    };
  }

  // 1. Product Detail Page: /products/:slug or /storefront/products/:slug
  const pdpMatch = cleanPath.match(/^(?:\/storefront)?\/products\/([^/]+)$/);
  if (pdpMatch && pdpMatch[1]) {
    return {
      view: 'pdp',
      productSlug: decodeURIComponent(pdpMatch[1]),
      searchQuery: '',
      filters: {},
    };
  }

  // 2. Category Route: /category/:slug or /categories/:slug
  const catMatch = cleanPath.match(/^\/categor(?:ies|y)\/([^/]+)$/);
  if (catMatch && catMatch[1]) {
    const categorySlug = decodeURIComponent(catMatch[1]);
    return {
      view: 'plp',
      productSlug: null,
      searchQuery: '',
      filters: { category: categorySlug, page: 1 },
    };
  }

  // 3. Search Route: /search
  if (cleanPath === '/search') {
    const q = params.get('q') || params.get('search') || '';
    return {
      view: 'plp',
      productSlug: null,
      searchQuery: q.trim(),
      filters: parseDiscoveryFilters(params),
    };
  }

  // 4. Products / Catalogue / PLP: /products, /catalogue, /catalog
  if (cleanPath === '/products' || cleanPath === '/catalogue' || cleanPath === '/catalog') {
    const q = params.get('q') || params.get('search') || '';

    return {
      view: 'plp',
      productSlug: null,
      searchQuery: q.trim(),
      filters: parseDiscoveryFilters(params),
    };
  }

  // 5. Default / Fallback: Home view
  return {
    view: 'home',
    productSlug: null,
    searchQuery: '',
    filters: {},
  };
}

function safeSyncHistory(url: string, replace = false) {
  if (
    typeof window !== 'undefined' &&
    window.history &&
    typeof window.history.pushState === 'function'
  ) {
    const current = window.location.pathname + window.location.search;
    if (current !== url) {
      if (replace && typeof window.history.replaceState === 'function') {
        window.history.replaceState(null, '', url);
      } else {
        window.history.pushState(null, '', url);
      }
    }
  }
}

function safeScrollToTop() {
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // jsdom environment does not implement window.scrollTo
    }
  }
}

export interface StorefrontContextValue {
  // Location & Tri-State Availability
  pincode: string | null;
  serviceArea: ServiceAreaSummary | null;
  isServiceable: boolean | null; // null = unlocalized, true = serviceable, false = unserviceable
  setPincodeResult: (pin: string, serviceable: boolean, serviceArea?: ServiceAreaSummary) => void;
  clearPincode: () => void;
  isLocationModalOpen: boolean;
  openLocationModal: () => void;
  closeLocationModal: () => void;

  // Commercial Segment (derived from verified AuthContext identity)
  customerSegment: StorefrontCustomerSegment;

  // Storefront API Client Instance
  apiClient: StorefrontClient;

  // View Navigation
  currentView: ViewType;
  selectedProductSlug: string | null;
  selectedOrderNumber: string | null;
  plpFilters: IStorefrontProductQuery;
  searchQueryText: string;
  navigateToHome: () => void;
  navigateToCategory: (categorySlug: string) => void;
  navigateToSearch: (q: string) => void;
  navigateToProduct: (productSlug: string) => void;
  navigateToPlp: (filters?: Partial<IStorefrontProductQuery>) => void;
  navigateToLogin: (redirectPath?: string, options?: { replace?: boolean }) => void;
  navigateToAccount: () => void;
  navigateToAddresses: () => void;
  navigateToOrders: () => void;
  navigateToOrderDetail: (orderNumber: string) => void;
  navigateToCart: () => void;
  navigateToCheckout: () => void;
  navigateToUrl: (url: string, options?: { replace?: boolean }) => void;
}

const DELIVERY_PIN_STORAGE_KEY = 'thehomez.customer.deliveryPincode';
const DELIVERY_META_STORAGE_KEY = 'thehomez.customer.deliveryLocationMeta';
const PIN_REGEX = /^\d{6}$/;

type StoredDeliveryMeta = {
  pincode: string;
  isServiceable: boolean | null;
  serviceArea: ServiceAreaSummary | null;
};

function readStoredDeliveryLocation(): StoredDeliveryMeta {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { pincode: '', isServiceable: null, serviceArea: null };
  }
  try {
    const pin = window.localStorage.getItem(DELIVERY_PIN_STORAGE_KEY)?.trim() ?? '';
    if (!PIN_REGEX.test(pin)) {
      return { pincode: '', isServiceable: null, serviceArea: null };
    }
    const rawMeta = window.localStorage.getItem(DELIVERY_META_STORAGE_KEY);
    if (rawMeta) {
      const parsed = JSON.parse(rawMeta) as Partial<StoredDeliveryMeta>;
      if (parsed.pincode === pin) {
        return {
          pincode: pin,
          isServiceable: typeof parsed.isServiceable === 'boolean' ? parsed.isServiceable : null,
          serviceArea: parsed.serviceArea ?? null,
        };
      }
    }
    return { pincode: pin, isServiceable: null, serviceArea: null };
  } catch {
    return { pincode: '', isServiceable: null, serviceArea: null };
  }
}

function writeStoredDeliveryLocation(
  pin: string | null,
  serviceable: boolean | null,
  area: ServiceAreaSummary | null,
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!pin || !PIN_REGEX.test(pin)) {
      window.localStorage.removeItem(DELIVERY_PIN_STORAGE_KEY);
      window.localStorage.removeItem(DELIVERY_META_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(DELIVERY_PIN_STORAGE_KEY, pin);
    window.localStorage.setItem(
      DELIVERY_META_STORAGE_KEY,
      JSON.stringify({ pincode: pin, isServiceable: serviceable, serviceArea: area }),
    );
  } catch {
    /* Storage is optional in private browsing. */
  }
}

const StorefrontContext = createContext<StorefrontContextValue | null>(null);

export const StorefrontProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const auth = useOptionalAuthContext();
  const initialStoredLocation = useMemo(() => readStoredDeliveryLocation(), []);

  const [pincode, setPincode] = useState<string | null>(
    initialStoredLocation.pincode || null,
  );
  const [serviceArea, setServiceArea] = useState<ServiceAreaSummary | null>(
    initialStoredLocation.serviceArea,
  );
  const [isServiceable, setIsServiceable] = useState<boolean | null>(
    initialStoredLocation.isServiceable,
  );
  const [isLocationModalOpen, setIsLocationModalOpen] = useState<boolean>(false);

  const hasB2BRole = Boolean(auth?.isAuthenticated && auth.user?.roles?.includes('B2B_CUSTOMER'));
  const customerSegment: StorefrontCustomerSegment = hasB2BRole ? 'B2B' : 'B2C';

  // Compute initial route directly from window.location (supports direct deep-link load & refresh)
  const initialRoute = useMemo<ParsedRoute>(() => {
    if (typeof window !== 'undefined' && window.location) {
      return parseLocationToRoute(window.location.pathname, window.location.search);
    }
    return {
      view: 'home',
      productSlug: null,
      orderNumber: null,
      searchQuery: '',
      filters: {},
    };
  }, []);

  // Navigation State initialized from URL
  const [currentView, setCurrentView] = useState<ViewType>(initialRoute.view);
  const [selectedProductSlug, setSelectedProductSlug] = useState<string | null>(
    initialRoute.productSlug,
  );
  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string | null>(
    initialRoute.orderNumber ?? null,
  );
  const [plpFilters, setPlpFilters] = useState<IStorefrontProductQuery>(() => ({
    ...initialRoute.filters,
    ...(initialStoredLocation.pincode ? { pincode: initialStoredLocation.pincode } : {}),
  }));
  const [searchQueryText, setSearchQueryText] = useState<string>(initialRoute.searchQuery);

  // Synchronize Browser History & Popstate (Back / Forward)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handlePopState = () => {
      const route = parseLocationToRoute(window.location.pathname, window.location.search);
      setCurrentView(route.view);
      setSelectedProductSlug(route.productSlug);
      setSelectedOrderNumber(route.orderNumber ?? null);
      setSearchQueryText(route.searchQuery);
      setPlpFilters({
        ...route.filters,
        ...(pincode ? { pincode } : {}),
      });
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [pincode]);

  // Clean up unknown/invalid paths on initial mount if not a known storefront/auth route
  useEffect(() => {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const cleanPath = window.location.pathname.replace(/\/+$/, '') || '/';
    const isKnownPath =
      cleanPath === '/' ||
      cleanPath === '/home' ||
      cleanPath === LOGIN_ROUTE_PATH ||
      cleanPath === ACCOUNT_ROUTE_PATH ||
      cleanPath === ADDRESSES_ROUTE_PATH ||
      cleanPath === ORDERS_ROUTE_PATH ||
      cleanPath === CART_ROUTE_PATH ||
      cleanPath === CHECKOUT_PREPARE_ROUTE_PATH ||
      cleanPath === '/addresses' ||
      cleanPath === '/orders' ||
      cleanPath === '/profile' ||
      cleanPath === '/products' ||
      cleanPath === '/catalogue' ||
      cleanPath === '/catalog' ||
      cleanPath === '/search' ||
      /^\/account\/orders\/[^/]+$/.test(cleanPath) ||
      /^(?:\/storefront)?\/products\/[^/]+$/.test(cleanPath) ||
      /^\/categor(?:ies|y)\/[^/]+$/.test(cleanPath);

    if (!isKnownPath) {
      window.history.replaceState(null, '', '/');
    }
  }, []);

  const authUserId = auth?.isAuthenticated ? (auth.user?.id ?? null) : null;
  const authFetch = auth?.authorizedFetch;

  const apiClient = useMemo(() => {
    return new StorefrontClient({
      ...(authFetch ? { fetchWithAuth: authFetch } : {}),
    });
  }, [authFetch, authUserId]);

  const profileClient = useMemo(() => {
    if (!authFetch || !authUserId) return null;
    return new ProfileClient({ fetchWithAuth: authFetch });
  }, [authFetch, authUserId]);

  const applyResolvedPin = useCallback(
    (pin: string, serviceable: boolean, area?: ServiceAreaSummary) => {
      const normalizedArea = serviceable && area ? area : null;
      setPincode(pin);
      setIsServiceable(serviceable);
      setServiceArea(normalizedArea);
      setPlpFilters((prev) => ({ ...prev, pincode: pin }));
      writeStoredDeliveryLocation(pin, serviceable, normalizedArea);
    },
    [],
  );

  // Hydrate initial stored PIN serviceability if cached without serviceability status
  useEffect(() => {
    const pin = initialStoredLocation.pincode;
    if (!pin || initialStoredLocation.isServiceable !== null) return;
    let cancelled = false;
    void apiClient
      .checkPincode(pin)
      .then((res) => {
        if (cancelled) return;
        applyResolvedPin(res.pincode, Boolean(res.serviceable), res.serviceArea ?? undefined);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [apiClient, applyResolvedPin, initialStoredLocation]);

  // Reconcile guest local PIN with authenticated customer's saved profile PIN.
  // Precedence rule:
  // 1) If the customer already has a saved `preferredPincode` on their profile, keep it (never silently overwrite).
  // 2) Otherwise, if the user selected a guest PIN locally, persist it to their profile.
  const reconciledUserIdRef = useRef<string | null>(null);
  const pincodeRef = useRef<string | null>(pincode);
  pincodeRef.current = pincode;

  useEffect(() => {
    if (!authUserId || !profileClient) {
      reconciledUserIdRef.current = null;
      return;
    }
    if (typeof window !== 'undefined' && window.location?.pathname === ACCOUNT_ROUTE_PATH) {
      return;
    }
    if (reconciledUserIdRef.current === authUserId) return;
    reconciledUserIdRef.current = authUserId;

    let cancelled = false;
    void (async () => {
      try {
        const profile = await profileClient.getProfile();
        if (cancelled) return;
        const savedPin = profile.preferredPincode;
        const localPin = pincodeRef.current;

        if (savedPin && PIN_REGEX.test(savedPin)) {
          if (savedPin !== localPin) {
            const check = await apiClient.checkPincode(savedPin).catch(() => null);
            if (cancelled) return;
            applyResolvedPin(
              savedPin,
              check ? Boolean(check.serviceable) : false,
              check?.serviceArea ?? undefined,
            );
          }
        } else if (localPin && PIN_REGEX.test(localPin)) {
          await profileClient.updateProfile({ preferredPincode: localPin }).catch(() => undefined);
        }
      } catch {
        // Profile fetch may be unavailable in isolated unit tests; keep local PIN intact.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authUserId, profileClient, apiClient, applyResolvedPin]);

  const setPincodeResult = useCallback(
    (pin: string, serviceable: boolean, area?: ServiceAreaSummary) => {
      applyResolvedPin(pin, serviceable, area);
      if (profileClient && PIN_REGEX.test(pin)) {
        void profileClient.updateProfile({ preferredPincode: pin }).catch(() => undefined);
      }
    },
    [applyResolvedPin, profileClient],
  );

  const clearPincode = useCallback(() => {
    setPincode(null);
    setServiceArea(null);
    setIsServiceable(null);
    writeStoredDeliveryLocation(null, null, null);
    setPlpFilters((prev) => {
      const next = { ...prev };
      delete next.pincode;
      delete next.inStockOnly;
      return next;
    });
    if (profileClient) {
      void profileClient.updateProfile({ preferredPincode: null }).catch(() => undefined);
    }
  }, [profileClient]);

  const openLocationModal = useCallback(() => setIsLocationModalOpen(true), []);
  const closeLocationModal = useCallback(() => setIsLocationModalOpen(false), []);

  const navigateToHome = useCallback(() => {
    setCurrentView('home');
    setSelectedProductSlug(null);
    setSearchQueryText('');
    safeSyncHistory('/');
    safeScrollToTop();
  }, []);

  const navigateToCategory = useCallback((categorySlug: string) => {
    setCurrentView('plp');
    setSelectedProductSlug(null);
    setSearchQueryText('');
    setPlpFilters((prev) => ({
      ...prev,
      category: categorySlug,
      page: 1,
    }));
    safeSyncHistory(`/products?category=${encodeURIComponent(categorySlug)}`);
    safeScrollToTop();
  }, []);

  const navigateToSearch = useCallback((q: string) => {
    const trimmed = q.trim();
    setCurrentView('plp');
    setSelectedProductSlug(null);
    setSearchQueryText(trimmed);
    setPlpFilters((prev) => ({
      ...prev,
      page: 1,
    }));
    safeSyncHistory(`/search?q=${encodeURIComponent(trimmed)}`);
    safeScrollToTop();
  }, []);

  const navigateToProduct = useCallback((productSlug: string) => {
    setSelectedProductSlug(productSlug);
    setCurrentView('pdp');
    safeSyncHistory(`/products/${encodeURIComponent(productSlug)}`);
    safeScrollToTop();
  }, []);

  const navigateToPlp = useCallback((filters: Partial<IStorefrontProductQuery> = {}) => {
    setCurrentView('plp');
    setSelectedProductSlug(null);
    setSearchQueryText('');
    setPlpFilters((prev) => ({
      ...prev,
      ...filters,
      page: 1,
    }));
    const params = new URLSearchParams();
    if (filters.category) params.set('category', filters.category);
    if (filters.brand) params.set('brand', filters.brand);
    if (filters.sort && filters.sort !== 'featured') params.set('sort', filters.sort);
    if (filters.inStockOnly) params.set('inStockOnly', 'true');
    const qs = params.toString();
    safeSyncHistory(qs ? `/products?${qs}` : '/products');
    safeScrollToTop();
  }, []);

  const navigateToLogin = useCallback(
    (redirectPath?: string, options?: { replace?: boolean }) => {
      const targetUrl = redirectPath ? buildLoginRedirectUrl(redirectPath) : LOGIN_ROUTE_PATH;
      setCurrentView('login');
      setSelectedProductSlug(null);
      setSearchQueryText('');
      safeSyncHistory(targetUrl, options?.replace ?? false);
      safeScrollToTop();
    },
    [],
  );

  const navigateToAccount = useCallback(() => {
    setCurrentView('account');
    setSelectedProductSlug(null);
    setSearchQueryText('');
    safeSyncHistory(ACCOUNT_ROUTE_PATH);
    safeScrollToTop();
  }, []);

  const navigateToAddresses = useCallback(() => {
    setCurrentView('addresses');
    setSelectedProductSlug(null);
    setSelectedOrderNumber(null);
    setSearchQueryText('');
    safeSyncHistory(ADDRESSES_ROUTE_PATH);
    safeScrollToTop();
  }, []);

  const navigateToOrders = useCallback(() => {
    setCurrentView('orders');
    setSelectedProductSlug(null);
    setSelectedOrderNumber(null);
    setSearchQueryText('');
    safeSyncHistory(ORDERS_ROUTE_PATH);
    safeScrollToTop();
  }, []);

  const navigateToOrderDetail = useCallback((orderNumber: string) => {
    const normalized = orderNumber.trim();
    setCurrentView('order-detail');
    setSelectedProductSlug(null);
    setSelectedOrderNumber(normalized);
    setSearchQueryText('');
    safeSyncHistory(buildOrderDetailPath(normalized));
    safeScrollToTop();
  }, []);

  const navigateToCart = useCallback(() => {
    setCurrentView('cart');
    setSelectedProductSlug(null);
    setSelectedOrderNumber(null);
    setSearchQueryText('');
    safeSyncHistory(CART_ROUTE_PATH);
    safeScrollToTop();
  }, []);

  const navigateToCheckout = useCallback(() => {
    setCurrentView('checkout');
    setSelectedProductSlug(null);
    setSelectedOrderNumber(null);
    setSearchQueryText('');
    safeSyncHistory(CHECKOUT_PREPARE_ROUTE_PATH);
    safeScrollToTop();
  }, []);

  const navigateToUrl = useCallback(
    (url: string, options?: { replace?: boolean }) => {
      const safeTarget = sanitizeRedirectPath(url);
      const qIdx = safeTarget.indexOf('?');
      const pathname = qIdx >= 0 ? safeTarget.slice(0, qIdx) : safeTarget;
      const search = qIdx >= 0 ? safeTarget.slice(qIdx) : '';
      const route = parseLocationToRoute(pathname, search);

      setCurrentView(route.view);
      setSelectedProductSlug(route.productSlug);
      setSelectedOrderNumber(route.orderNumber ?? null);
      setSearchQueryText(route.searchQuery);
      setPlpFilters({
        ...route.filters,
        ...(pincode ? { pincode } : {}),
      });
      safeSyncHistory(safeTarget, options?.replace ?? false);
      safeScrollToTop();
    },
    [pincode],
  );

  const value = useMemo<StorefrontContextValue>(
    () => ({
      pincode,
      serviceArea,
      isServiceable,
      setPincodeResult,
      clearPincode,
      isLocationModalOpen,
      openLocationModal,
      closeLocationModal,
      customerSegment,
      apiClient,
      currentView,
      selectedProductSlug,
      selectedOrderNumber,
      plpFilters,
      searchQueryText,
      navigateToHome,
      navigateToCategory,
      navigateToSearch,
      navigateToProduct,
      navigateToPlp,
      navigateToLogin,
      navigateToAccount,
      navigateToAddresses,
      navigateToOrders,
      navigateToOrderDetail,
      navigateToCart,
      navigateToCheckout,
      navigateToUrl,
    }),
    [
      pincode,
      serviceArea,
      isServiceable,
      setPincodeResult,
      clearPincode,
      isLocationModalOpen,
      openLocationModal,
      closeLocationModal,
      customerSegment,
      apiClient,
      currentView,
      selectedProductSlug,
      selectedOrderNumber,
      plpFilters,
      searchQueryText,
      navigateToHome,
      navigateToCategory,
      navigateToSearch,
      navigateToProduct,
      navigateToPlp,
      navigateToLogin,
      navigateToAccount,
      navigateToAddresses,
      navigateToOrders,
      navigateToOrderDetail,
      navigateToCart,
      navigateToCheckout,
      navigateToUrl,
    ],
  );

  return <StorefrontContext.Provider value={value}>{children}</StorefrontContext.Provider>;
};

export function useOptionalStorefront(): StorefrontContextValue | null {
  return useContext(StorefrontContext);
}

export function useStorefront(): StorefrontContextValue {
  const context = useContext(StorefrontContext);
  if (!context) {
    throw new Error('useStorefront must be used within a StorefrontProvider');
  }
  return context;
}
