/**
 * Storefront Deterministic Sort Selector
 *
 * Implements canonical sorting options (AC-DISCOV-17):
 * - featured (Default)
 * - newest
 * - price_asc
 * - price_desc
 * - title_asc
 * - title_desc
 */

import React from 'react';
import { FiChevronDown } from 'react-icons/fi';
import type { StorefrontSortOption } from '@thehomez/shared-types';

export interface SortSelectorProps {
  value: StorefrontSortOption;
  onChange: (sort: StorefrontSortOption) => void;
}

export const SortSelector: React.FC<SortSelectorProps> = ({ value, onChange }) => {
  return (
    <div className="thz-sort-control">
      <label htmlFor="thz-sort-select" className="thz-sort-label">
        Sort by:
      </label>
      <div className="thz-sort-select-wrap">
        <select
          id="thz-sort-select"
          className="thz-sort-select"
          value={value}
          onChange={(e) => onChange(e.target.value as StorefrontSortOption)}
          aria-label="Sort product catalogue"
        >
          <option value="featured">Featured & Recommended</option>
          <option value="newest">Newest Additions</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="title_asc">Name: A to Z</option>
          <option value="title_desc">Name: Z to A</option>
        </select>
        <FiChevronDown size={16} className="thz-sort-chevron" aria-hidden="true" />
      </div>
    </div>
  );
};
