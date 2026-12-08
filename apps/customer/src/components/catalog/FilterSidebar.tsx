/**
 * Storefront Catalog Filter Sidebar & Controls
 *
 * Supports:
 * - Multiple brand selection (checkboxes when facets are available + text fallback)
 * - Category selection
 * - Price range filter (Rupees -> paise)
 * - In-stock only toggle (guarded by pincode presence per schema invariant)
 * - Live mode (immediate updates) and Apply mode (pending draft + Apply / Cancel)
 * - Selected filter count and Clear All action
 */

import React, { useState, useEffect } from 'react';
import { FiCheck, FiFilter, FiX } from 'react-icons/fi';
import type { ICategoryTreeItem, IStorefrontProductQuery } from '@thehomez/shared-types';
import { useStorefront } from '../../context/StorefrontContext.js';

export type FilterInteractionMode = 'live' | 'apply';

export interface ExtendedFilterState extends IStorefrontProductQuery {
  brands?: string[];
}

export interface FilterSidebarProps {
  filters: ExtendedFilterState;
  onFilterChange: (filters: ExtendedFilterState) => void;
  availableBrands?: string[];
  categories?: ICategoryTreeItem[];
  mode?: FilterInteractionMode;
  onModeChange?: (mode: FilterInteractionMode) => void;
  onCancel?: () => void;
  isMobileDrawer?: boolean;
}

export function countActiveFilters(filters: ExtendedFilterState): number {
  let count = 0;
  if (filters.brands && filters.brands.length > 0) {
    count += filters.brands.length;
  } else if (filters.brand) {
    count += 1;
  }
  if (filters.category) count += 1;
  if (filters.minPricePaise !== undefined) count += 1;
  if (filters.maxPricePaise !== undefined) count += 1;
  if (filters.inStockOnly) count += 1;
  return count;
}

export const FilterSidebar: React.FC<FilterSidebarProps> = ({
  filters,
  onFilterChange,
  availableBrands = [],
  categories = [],
  mode = 'live',
  onModeChange,
  onCancel,
  isMobileDrawer = false,
}) => {
  const { pincode } = useStorefront();

  const initialBrands =
    filters.brands && filters.brands.length > 0
      ? filters.brands
      : filters.brand
        ? filters.brand
            .split(',')
            .map((b) => b.trim())
            .filter(Boolean)
        : [];

  const [selectedBrands, setSelectedBrands] = useState<string[]>(initialBrands);
  const [brandInput, setBrandInput] = useState(
    availableBrands.length === 0 ? filters.brand || '' : '',
  );
  const [category, setCategory] = useState(filters.category || '');
  const [minPriceRupees, setMinPriceRupees] = useState(
    filters.minPricePaise !== undefined ? String(filters.minPricePaise / 100) : '',
  );
  const [maxPriceRupees, setMaxPriceRupees] = useState(
    filters.maxPricePaise !== undefined ? String(filters.maxPricePaise / 100) : '',
  );
  const [inStockOnly, setInStockOnly] = useState(Boolean(filters.inStockOnly));

  useEffect(() => {
    const nextBrands =
      filters.brands && filters.brands.length > 0
        ? filters.brands
        : filters.brand
          ? filters.brand
              .split(',')
              .map((b) => b.trim())
              .filter(Boolean)
          : [];
    setSelectedBrands(nextBrands);
    setBrandInput(availableBrands.length === 0 ? filters.brand || '' : '');
    setCategory(filters.category || '');
    setMinPriceRupees(
      filters.minPricePaise !== undefined ? String(filters.minPricePaise / 100) : '',
    );
    setMaxPriceRupees(
      filters.maxPricePaise !== undefined ? String(filters.maxPricePaise / 100) : '',
    );
    setInStockOnly(Boolean(filters.inStockOnly));
  }, [filters, availableBrands.length]);

  const buildNextFilters = (overrides?: {
    brands?: string[];
    brandText?: string;
    category?: string;
    minRupees?: string;
    maxRupees?: string;
    inStock?: boolean;
  }): ExtendedFilterState => {
    const nextBrands = overrides?.brands ?? selectedBrands;
    const nextBrandText = overrides?.brandText ?? brandInput;
    const nextCategory = overrides?.category ?? category;
    const nextMin = overrides?.minRupees ?? minPriceRupees;
    const nextMax = overrides?.maxRupees ?? maxPriceRupees;
    const nextInStock = overrides?.inStock ?? inStockOnly;

    const newFilters: ExtendedFilterState = {
      ...filters,
      page: 1,
    };

    if (availableBrands.length > 0) {
      if (nextBrands.length > 0) {
        newFilters.brands = nextBrands;
        newFilters.brand = nextBrands.join(',');
      } else {
        delete newFilters.brands;
        delete newFilters.brand;
      }
    } else if (nextBrandText.trim()) {
      const parsed = nextBrandText
        .split(',')
        .map((b) => b.trim())
        .filter(Boolean);
      newFilters.brands = parsed;
      newFilters.brand = nextBrandText.trim();
    } else {
      delete newFilters.brands;
      delete newFilters.brand;
    }

    if (nextCategory) {
      newFilters.category = nextCategory;
    } else {
      delete newFilters.category;
    }

    const minP = nextMin ? Math.round(Number(nextMin) * 100) : undefined;
    const maxP = nextMax ? Math.round(Number(nextMax) * 100) : undefined;

    if (minP !== undefined && !isNaN(minP) && minP >= 0) {
      newFilters.minPricePaise = minP;
    } else {
      delete newFilters.minPricePaise;
    }

    if (maxP !== undefined && !isNaN(maxP) && maxP >= 0) {
      newFilters.maxPricePaise = maxP;
    } else {
      delete newFilters.maxPricePaise;
    }

    if (nextInStock && pincode) {
      newFilters.inStockOnly = true;
    } else {
      delete newFilters.inStockOnly;
    }

    return newFilters;
  };

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    onFilterChange(buildNextFilters());
  };

  const handleReset = () => {
    setSelectedBrands([]);
    setBrandInput('');
    setCategory('');
    setMinPriceRupees('');
    setMaxPriceRupees('');
    setInStockOnly(false);

    const cleared: ExtendedFilterState = {
      pincode: filters.pincode,
      page: 1,
      limit: filters.limit,
      sort: filters.sort,
    };
    onFilterChange(cleared);
  };

  const handleBrandToggle = (brandName: string) => {
    const exists = selectedBrands.includes(brandName);
    const nextBrands = exists
      ? selectedBrands.filter((b) => b !== brandName)
      : [...selectedBrands, brandName];
    setSelectedBrands(nextBrands);
    if (mode === 'live') {
      onFilterChange(buildNextFilters({ brands: nextBrands }));
    }
  };

  const handleCategoryChange = (nextCat: string) => {
    setCategory(nextCat);
    if (mode === 'live') {
      onFilterChange(buildNextFilters({ category: nextCat }));
    }
  };

  const handleInStockToggle = (checked: boolean) => {
    setInStockOnly(checked);
    if (mode === 'live') {
      onFilterChange(buildNextFilters({ inStock: checked }));
    }
  };

  const draftFilterCount =
    selectedBrands.length +
    (availableBrands.length === 0 && brandInput.trim() ? 1 : 0) +
    (category ? 1 : 0) +
    (minPriceRupees ? 1 : 0) +
    (maxPriceRupees ? 1 : 0) +
    (inStockOnly ? 1 : 0);

  return (
    <aside
      className={`thz-filter-sidebar${isMobileDrawer ? ' mobile-drawer' : ''}`}
      aria-label="Catalogue filters"
    >
      <div className="thz-filter-header">
        <div className="thz-filter-title-group">
          <FiFilter size={16} aria-hidden="true" />
          <h3>Filters</h3>
          {draftFilterCount > 0 ? (
            <span className="thz-filter-count-pill" aria-label={`${draftFilterCount} filters selected`}>
              {draftFilterCount}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="thz-link-btn"
          style={{ fontSize: '0.825rem' }}
          onClick={handleReset}
        >
          Clear All
        </button>
      </div>

      {/* Live vs Apply Mode Switcher */}
      {onModeChange ? (
        <div className="thz-filter-mode-row" role="group" aria-label="Filter update mode">
          <button
            type="button"
            className={`thz-filter-mode-btn${mode === 'live' ? ' active' : ''}`}
            onClick={() => onModeChange('live')}
            aria-pressed={mode === 'live'}
          >
            Live
          </button>
          <button
            type="button"
            className={`thz-filter-mode-btn${mode === 'apply' ? ' active' : ''}`}
            onClick={() => onModeChange('apply')}
            aria-pressed={mode === 'apply'}
          >
            Apply
          </button>
        </div>
      ) : null}

      <form onSubmit={handleApply} className="thz-filter-form">
        {/* Category Filter */}
        {categories.length > 0 ? (
          <div className="thz-filter-group">
            <label htmlFor="filter-category" className="thz-filter-label">
              Category
            </label>
            <select
              id="filter-category"
              className="thz-filter-select"
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value)}
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.slug}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {/* In-Stock Filter Guard */}
        <div className="thz-filter-group">
          <label
            className={`thz-filter-checkbox-label${!pincode ? ' disabled' : ''}`}
          >
            <input
              type="checkbox"
              checked={inStockOnly}
              disabled={!pincode}
              onChange={(e) => handleInStockToggle(e.target.checked)}
            />
            <span>In-Stock Only</span>
          </label>
          {!pincode && (
            <p className="thz-filter-hint">
              Enter delivery PIN code to filter by local stock
            </p>
          )}
        </div>

        {/* Multi-Brand Filter */}
        <div className="thz-filter-group">
          <span className="thz-filter-label">
            Brand {selectedBrands.length > 0 ? `(${selectedBrands.length})` : ''}
          </span>
          {availableBrands.length > 0 ? (
            <div className="thz-filter-brand-list" role="group" aria-label="Filter by brand">
              {availableBrands.map((b) => {
                const checked = selectedBrands.includes(b);
                return (
                  <label key={b} className={`thz-filter-brand-option${checked ? ' checked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleBrandToggle(b)}
                    />
                    <span className="thz-filter-brand-check" aria-hidden="true">
                      {checked ? <FiCheck size={12} /> : null}
                    </span>
                    <span className="thz-filter-brand-name">{b}</span>
                  </label>
                );
              })}
            </div>
          ) : (
            <input
              id="filter-brand"
              type="text"
              className="thz-filter-input"
              placeholder="e.g. UltraTech, Havells"
              value={brandInput}
              onChange={(e) => setBrandInput(e.target.value)}
              aria-label="Brand"
            />
          )}
        </div>

        {/* Price Range Filter */}
        <div className="thz-filter-group">
          <span className="thz-filter-label">Price Range (₹)</span>
          <div className="thz-filter-price-row">
            <input
              type="number"
              placeholder="Min"
              min={0}
              className="thz-filter-input"
              value={minPriceRupees}
              onChange={(e) => setMinPriceRupees(e.target.value)}
              onBlur={() => {
                if (mode === 'live') {
                  onFilterChange(buildNextFilters());
                }
              }}
              aria-label="Minimum price in rupees"
            />
            <span className="thz-filter-price-sep">–</span>
            <input
              type="number"
              placeholder="Max"
              min={0}
              className="thz-filter-input"
              value={maxPriceRupees}
              onChange={(e) => setMaxPriceRupees(e.target.value)}
              onBlur={() => {
                if (mode === 'live') {
                  onFilterChange(buildNextFilters());
                }
              }}
              aria-label="Maximum price in rupees"
            />
          </div>
        </div>

        {/* Apply & Cancel Actions */}
        <div className="thz-filter-actions">
          <button type="submit" className="thz-btn-primary thz-filter-apply-btn">
            Apply Filters
          </button>
          {(mode === 'apply' || isMobileDrawer) && onCancel ? (
            <button
              type="button"
              className="thz-btn-secondary thz-filter-cancel-btn"
              onClick={onCancel}
            >
              <FiX size={15} aria-hidden="true" />
              <span>Cancel</span>
            </button>
          ) : null}
        </div>
      </form>
    </aside>
  );
};
