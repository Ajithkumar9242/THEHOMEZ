/**
 * TheHomez Product Listing Page (PLP) & Search Results View
 *
 * Implements:
 * - Direct execution against GET /api/v1/storefront/products or /storefront/search
 * - Multi-brand selection (parallel backend queries per brand when >1 selected)
 * - Live mode and Apply mode filtering + Mobile Filter Bottom Sheet
 * - Active filter chips, selected filter count, and Clear All
 * - Canonical sorting (AC-DISCOV-17) and bounded pagination (1 to 50)
 */

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FiAlertTriangle, FiFilter, FiX } from 'react-icons/fi';
import { useStorefront } from '../context/StorefrontContext.js';
import { ProductCard } from '../components/catalog/ProductCard.js';
import {
  FilterSidebar,
  countActiveFilters,
  type ExtendedFilterState,
  type FilterInteractionMode,
} from '../components/catalog/FilterSidebar.js';
import { SortSelector } from '../components/catalog/SortSelector.js';
import { LoadingSkeleton } from '../components/common/LoadingSkeleton.js';
import { EmptyState } from '../components/common/EmptyState.js';
import { ErrorDisplay } from '../components/common/ErrorBoundary.js';
import type {
  ICategoryTreeItem,
  IStorefrontProductCard,
  IStorefrontPagination,
  StorefrontSortOption,
  IStorefrontProductQuery,
} from '@thehomez/shared-types';

function resolveProductSortPrice(p: IStorefrontProductCard): number {
  return p.hasVariants ? p.priceRange.minPricePaise : p.pricing.pricePaise;
}

function sortMergedProducts(
  items: IStorefrontProductCard[],
  sort?: StorefrontSortOption,
): IStorefrontProductCard[] {
  const copy = [...items];
  switch (sort) {
    case 'price_asc':
      return copy.sort((a, b) => resolveProductSortPrice(a) - resolveProductSortPrice(b));
    case 'price_desc':
      return copy.sort((a, b) => resolveProductSortPrice(b) - resolveProductSortPrice(a));
    case 'title_asc':
      return copy.sort((a, b) => a.title.localeCompare(b.title));
    case 'title_desc':
      return copy.sort((a, b) => b.title.localeCompare(a.title));
    default:
      return copy;
  }
}

export const ProductListingView: React.FC = () => {
  const {
    pincode,
    isServiceable,
    apiClient,
    plpFilters,
    searchQueryText,
    navigateToHome,
    openLocationModal,
  } = useStorefront();

  const [products, setProducts] = useState<IStorefrontProductCard[]>([]);
  const [pagination, setPagination] = useState<IStorefrontPagination>({
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [availableBrands, setAvailableBrands] = useState<string[]>([]);
  const [categories, setCategories] = useState<ICategoryTreeItem[]>([]);
  const [filterMode, setFilterMode] = useState<FilterInteractionMode>('live');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  // Active query state
  const [queryState, setQueryState] = useState<ExtendedFilterState>(() => ({
    ...plpFilters,
    ...(plpFilters.brand
      ? {
          brands: plpFilters.brand
            .split(',')
            .map((b) => b.trim())
            .filter(Boolean),
        }
      : {}),
    pincode: pincode || undefined,
    limit: 20,
    page: plpFilters.page ?? 1,
  }));

  // Sync external filters from context
  useEffect(() => {
    setQueryState((prev) => ({
      ...prev,
      ...plpFilters,
      ...(plpFilters.brand
        ? {
            brands: plpFilters.brand
              .split(',')
              .map((b) => b.trim())
              .filter(Boolean),
          }
        : {}),
      pincode: pincode || undefined,
    }));
  }, [plpFilters, pincode]);

  const loadProducts = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const selectedBrands =
        queryState.brands && queryState.brands.length > 0
          ? queryState.brands
          : queryState.brand
            ? queryState.brand
                .split(',')
                .map((b) => b.trim())
                .filter(Boolean)
            : [];

      const baseQuery: IStorefrontProductQuery = {
        ...queryState,
        pincode: pincode || undefined,
        includeFacets: true,
      };
      delete (baseQuery as ExtendedFilterState).brands;
      if (!pincode) delete baseQuery.inStockOnly;

      const fetchSingle = async (q: IStorefrontProductQuery) => {
        if (searchQueryText.trim().length >= 2) {
          return apiClient.searchProducts({
            q: searchQueryText.trim(),
            ...q,
          });
        }
        return apiClient.listProducts(q);
      };

      if (selectedBrands.length <= 1) {
        const singleQuery: IStorefrontProductQuery = {
          ...baseQuery,
          ...(selectedBrands.length === 1 ? { brand: selectedBrands[0] } : {}),
        };
        if (selectedBrands.length === 0) delete singleQuery.brand;

        const response = await fetchSingle(singleQuery);
        setProducts(response.items);
        setPagination(response.pagination);

        const facetBrands = response.facets?.brands?.map((b) => b.brand).filter(Boolean) ?? [];
        const itemBrands = response.items.map((i) => i.brand).filter(Boolean);
        const discovered = Array.from(new Set([...facetBrands, ...itemBrands]));
        if (discovered.length > 0) {
          setAvailableBrands((prev) => Array.from(new Set([...prev, ...discovered])));
        }
      } else {
        const responses = await Promise.all(
          selectedBrands.map((brandName) =>
            fetchSingle({
              ...baseQuery,
              brand: brandName,
              page: 1,
            }),
          ),
        );

        const mergedMap = new Map<string, IStorefrontProductCard>();
        const discoveredBrands = new Set<string>();
        for (const res of responses) {
          for (const item of res.items) {
            mergedMap.set(item.id, item);
            if (item.brand) discoveredBrands.add(item.brand);
          }
          for (const b of res.facets?.brands ?? []) {
            if (b.brand) discoveredBrands.add(b.brand);
          }
        }

        const mergedItems = sortMergedProducts(Array.from(mergedMap.values()), queryState.sort);
        setProducts(mergedItems);
        setPagination({
          total: mergedItems.length,
          page: 1,
          limit: queryState.limit ?? 20,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        });
        if (discoveredBrands.size > 0) {
          setAvailableBrands((prev) => Array.from(new Set([...prev, ...discoveredBrands])));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to retrieve materials catalogue');
    } finally {
      setLoading(false);
    }
  }, [apiClient, searchQueryText, queryState, pincode]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  // Fetch categories for filter dropdown after initial product load (best-effort)
  useEffect(() => {
    let mounted = true;
    apiClient
      .getCategories()
      .then((cats) => {
        if (mounted && Array.isArray(cats)) {
          setCategories([...cats].sort((a, b) => a.displayOrder - b.displayOrder));
        }
      })
      .catch(() => {
        // Ignore category fetch failures in isolated tests
      });
    return () => {
      mounted = false;
    };
  }, [apiClient]);

  const handleSortChange = (newSort: StorefrontSortOption) => {
    setQueryState((prev) => ({ ...prev, sort: newSort, page: 1 }));
  };

  const handleFilterChange = (newFilters: ExtendedFilterState) => {
    setQueryState(newFilters);
  };

  const handleClearAllFilters = () => {
    setQueryState((prev) => ({
      pincode: prev.pincode,
      page: 1,
      limit: prev.limit,
      sort: prev.sort,
    }));
  };

  const handlePageChange = (newPage: number) => {
    setQueryState((prev) => ({ ...prev, page: newPage }));
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const isSearchMode = searchQueryText.trim().length >= 2;
  const activeFilterCount = useMemo(() => countActiveFilters(queryState), [queryState]);
  const selectedBrands = useMemo(
    () =>
      queryState.brands && queryState.brands.length > 0
        ? queryState.brands
        : queryState.brand
          ? queryState.brand
              .split(',')
              .map((b) => b.trim())
              .filter(Boolean)
          : [],
    [queryState.brands, queryState.brand],
  );

  // Synchronize active PLP filter/sort/page state with browser URL using replaceState
  useEffect(() => {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const params = new URLSearchParams();
    if (queryState.category) params.set('category', queryState.category);
    if (isSearchMode) {
      params.set('q', searchQueryText.trim());
    }
    if (queryState.subcategory) params.set('subcategory', queryState.subcategory);
    if (selectedBrands.length > 0) params.set('brand', selectedBrands.join(','));
    if (queryState.minPricePaise !== undefined)
      params.set('minPricePaise', String(queryState.minPricePaise));
    if (queryState.maxPricePaise !== undefined)
      params.set('maxPricePaise', String(queryState.maxPricePaise));
    if (queryState.inStockOnly) params.set('inStockOnly', 'true');
    if (queryState.sort && queryState.sort !== 'featured') params.set('sort', queryState.sort);
    if (queryState.page && queryState.page > 1) params.set('page', String(queryState.page));

    const queryString = params.toString();
    const pathname = isSearchMode ? '/search' : '/products';
    window.history.replaceState(null, '', queryString ? `${pathname}?${queryString}` : pathname);
  }, [queryState, isSearchMode, searchQueryText, selectedBrands]);

  const removeBrandFilter = (brandToRemove: string) => {
    const remaining = selectedBrands.filter((b) => b !== brandToRemove);
    setQueryState((prev) => {
      const next: ExtendedFilterState = { ...prev, page: 1 };
      if (remaining.length > 0) {
        next.brands = remaining;
        next.brand = remaining.join(',');
      } else {
        delete next.brands;
        delete next.brand;
      }
      return next;
    });
  };

  const pageTitle = isSearchMode
    ? `Search Results for "${searchQueryText}"`
    : queryState.category
      ? `Materials: ${queryState.category}`
      : 'All Construction Materials';

  return (
    <div className="thz-plp-view">
      {/* Unserviceable Warning Notice (Decision #50 / AC-DISCOV-25) */}
      {isServiceable === false && pincode && (
        <div className="thz-notice-banner warning" role="status">
          <FiAlertTriangle size={20} aria-hidden="true" style={{ color: 'var(--thz-warning-text)', flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <strong>Delivery Not Available in Postal Code {pincode}</strong>
            <p style={{ fontSize: '0.875rem', marginTop: '2px' }}>
              We do not deliver to this postal code yet. You are browsing the catalogue in view-only
              mode. Local inventory and ordering actions are locked.
            </p>
          </div>
          <button
            type="button"
            className="thz-btn-secondary"
            onClick={openLocationModal}
            style={{ fontSize: '0.825rem' }}
          >
            Change PIN
          </button>
        </div>
      )}

      {/* Header & Breadcrumb Bar */}
      <div className="thz-plp-header">
        <nav aria-label="Breadcrumb" className="thz-breadcrumb-nav">
          <button type="button" onClick={navigateToHome} className="thz-breadcrumb-btn">
            Home
          </button>
          <span className="thz-breadcrumb-separator">/</span>
          <span className="thz-breadcrumb-current">{isSearchMode ? 'Search' : 'Catalogue'}</span>
          {queryState.category && (
            <>
              <span className="thz-breadcrumb-separator">/</span>
              <span className="thz-breadcrumb-current">{queryState.category}</span>
            </>
          )}
        </nav>

        <div className="thz-plp-title-row">
          <div>
            <h1 className="thz-plp-title">{pageTitle}</h1>
            <p className="thz-plp-count" role="status" aria-live="polite">
              Showing {pagination.total} {pagination.total === 1 ? 'item' : 'items'}
              {activeFilterCount > 0 ? ` · ${activeFilterCount} filter${activeFilterCount === 1 ? '' : 's'} active` : ''}
            </p>
          </div>

          <div className="thz-plp-toolbar">
            <button
              type="button"
              className="thz-mobile-filter-trigger"
              onClick={() => setMobileFilterOpen(true)}
              aria-label={`Open filters${activeFilterCount > 0 ? ` (${activeFilterCount} active)` : ''}`}
            >
              <FiFilter size={16} aria-hidden="true" />
              <span>Filters</span>
              {activeFilterCount > 0 ? (
                <span className="thz-filter-count-pill">{activeFilterCount}</span>
              ) : null}
            </button>

            <SortSelector
              value={(queryState.sort as StorefrontSortOption) || 'featured'}
              onChange={handleSortChange}
            />
          </div>
        </div>

        {/* Active Filter Chips */}
        {activeFilterCount > 0 ? (
          <div className="thz-active-filter-chips" aria-label="Active filters">
            {selectedBrands.map((b) => (
              <button
                key={`chip-brand-${b}`}
                type="button"
                className="thz-active-filter-chip"
                onClick={() => removeBrandFilter(b)}
                aria-label={`Remove brand filter ${b}`}
              >
                <span>Brand: {b}</span>
                <FiX size={13} aria-hidden="true" />
              </button>
            ))}
            {queryState.category ? (
              <button
                type="button"
                className="thz-active-filter-chip"
                onClick={() =>
                  setQueryState((prev) => {
                    const next = { ...prev, page: 1 };
                    delete next.category;
                    return next;
                  })
                }
                aria-label={`Remove category filter ${queryState.category}`}
              >
                <span>Category: {queryState.category}</span>
                <FiX size={13} aria-hidden="true" />
              </button>
            ) : null}
            {queryState.minPricePaise !== undefined || queryState.maxPricePaise !== undefined ? (
              <button
                type="button"
                className="thz-active-filter-chip"
                onClick={() =>
                  setQueryState((prev) => {
                    const next = { ...prev, page: 1 };
                    delete next.minPricePaise;
                    delete next.maxPricePaise;
                    return next;
                  })
                }
                aria-label="Remove price range filter"
              >
                <span>
                  Price: ₹{queryState.minPricePaise !== undefined ? queryState.minPricePaise / 100 : 0} –{' '}
                  {queryState.maxPricePaise !== undefined ? `₹${queryState.maxPricePaise / 100}` : 'Any'}
                </span>
                <FiX size={13} aria-hidden="true" />
              </button>
            ) : null}
            {queryState.inStockOnly ? (
              <button
                type="button"
                className="thz-active-filter-chip"
                onClick={() =>
                  setQueryState((prev) => {
                    const next = { ...prev, page: 1 };
                    delete next.inStockOnly;
                    return next;
                  })
                }
                aria-label="Remove in-stock filter"
              >
                <span>In-Stock Only</span>
                <FiX size={13} aria-hidden="true" />
              </button>
            ) : null}
            <button type="button" className="thz-link-btn" onClick={handleClearAllFilters}>
              Clear All
            </button>
          </div>
        ) : null}
      </div>

      {/* Responsive PLP Layout Stylesheet */}
      <style>{`
        .thz-plp-layout {
          display: grid;
          grid-template-columns: minmax(240px, 280px) 1fr;
          gap: 24px;
          align-items: start;
        }
        @media (max-width: 768px) {
          .thz-plp-layout {
            grid-template-columns: 1fr;
            gap: 16px;
          }
        }
      `}</style>

      {/* Grid Layout: Desktop Sidebar + Product Grid */}
      <div className="thz-plp-layout">
        <div className="thz-plp-desktop-sidebar">
          <FilterSidebar
            filters={queryState}
            onFilterChange={handleFilterChange}
            availableBrands={availableBrands}
            categories={categories}
            mode={filterMode}
            onModeChange={setFilterMode}
          />
        </div>

        {/* Content Area */}
        <section aria-labelledby="product-results-title">
          <h2 id="product-results-title" className="sr-only" style={{ display: 'none' }}>
            Products List
          </h2>

          {loading && <LoadingSkeleton count={6} />}

          {error && <ErrorDisplay message={error} onRetry={loadProducts} />}

          {!loading && !error && products.length === 0 && (
            <EmptyState
              title={isSearchMode ? 'No matching materials found' : 'No materials match your filters'}
              message={
                isSearchMode
                  ? `Zero products matched "${searchQueryText}". Try adjusting your keywords or clearing filters.`
                  : 'There are currently no active products matching the selected filters.'
              }
            />
          )}

          {!loading && !error && products.length > 0 && (
            <>
              <div className="thz-product-grid">
                {products.map((item) => (
                  <ProductCard key={item.id} product={item} />
                ))}
              </div>

              {/* Pagination Controls (Strictly Bounded 1 to 50) */}
              {pagination.totalPages > 1 && (
                <nav className="thz-pagination" aria-label="Catalogue pagination">
                  <button
                    type="button"
                    className="thz-page-btn"
                    disabled={!pagination.hasPrevPage}
                    onClick={() => handlePageChange(pagination.page - 1)}
                    aria-label="Go to previous page"
                  >
                    ← Previous
                  </button>

                  <span className="thz-page-info">
                    Page {pagination.page} of {pagination.totalPages}
                  </span>

                  <button
                    type="button"
                    className="thz-page-btn"
                    disabled={!pagination.hasNextPage}
                    onClick={() => handlePageChange(pagination.page + 1)}
                    aria-label="Go to next page"
                  >
                    Next →
                  </button>
                </nav>
              )}
            </>
          )}
        </section>
      </div>

      {/* Mobile Filter Bottom Sheet */}
      <AnimatePresence>
        {mobileFilterOpen ? (
          <motion.div
            className="thz-filter-sheet-backdrop"
            role="presentation"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setMobileFilterOpen(false);
              }
            }}
          >
            <motion.div
              className="thz-filter-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="Filter materials"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <FilterSidebar
                filters={queryState}
                onFilterChange={(next) => {
                  handleFilterChange(next);
                  setMobileFilterOpen(false);
                }}
                availableBrands={availableBrands}
                categories={categories}
                mode="apply"
                onCancel={() => setMobileFilterOpen(false)}
                isMobileDrawer
              />
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};
