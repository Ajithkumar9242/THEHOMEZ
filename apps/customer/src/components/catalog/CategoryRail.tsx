/**
 * Category Navigation Rail / Grid
 *
 * Renders active root categories fetched from GET /api/v1/categories.
 * Clicking a category filters the Product Listing Page (PLP).
 */

import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  FiArrowRight,
  FiBox,
  FiDroplet,
  FiGrid,
  FiLayers,
  FiTool,
  FiZap,
} from 'react-icons/fi';
import type { ICategoryTreeItem } from '@thehomez/shared-types';
import { useStorefront } from '../../context/StorefrontContext.js';

const getCategoryIcon = (slug: string) => {
  switch (slug) {
    case 'structural-steel':
      return <FiTool size={22} aria-hidden="true" />;
    case 'cement-concrete':
      return <FiLayers size={22} aria-hidden="true" />;
    case 'masonry-blocks':
      return <FiGrid size={22} aria-hidden="true" />;
    case 'plumbing-sanitary':
    case 'plumbing':
      return <FiDroplet size={22} aria-hidden="true" />;
    case 'electrical':
    case 'electrical-lighting':
      return <FiZap size={22} aria-hidden="true" />;
    default:
      return <FiBox size={22} aria-hidden="true" />;
  }
};

export const CategoryRail: React.FC = () => {
  const { apiClient, navigateToCategory } = useStorefront();
  const prefersReducedMotion = useReducedMotion();
  const [categories, setCategories] = useState<ICategoryTreeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const fetchCategories = async () => {
      try {
        setLoading(true);
        const data = await apiClient.getCategories();
        if (isMounted) {
          const sorted = [...data].sort((a, b) => a.displayOrder - b.displayOrder);
          setCategories(sorted);
        }
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : 'Failed to load categories');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchCategories();
    return () => {
      isMounted = false;
    };
  }, [apiClient]);

  if (loading) {
    return (
      <section className="thz-category-rail-section" aria-label="Loading material categories">
        <div className="thz-category-rail-header">
          <div>
            <span className="thz-section-eyebrow">Shop by Category</span>
            <h2 className="thz-section-title">Explore Building Materials</h2>
          </div>
        </div>
        <div className="thz-cat-grid">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="thz-skeleton-card"
              style={{ height: '148px', borderRadius: '12px' }}
            />
          ))}
        </div>
      </section>
    );
  }

  if (error || categories.length === 0) {
    return null;
  }

  const canObserveInView = typeof IntersectionObserver !== 'undefined';

  return (
    <motion.section
      className="thz-category-rail-section"
      aria-labelledby="cat-rail-title"
      initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
      {...(canObserveInView
        ? { whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 'some' as const } }
        : { animate: { opacity: 1, y: 0 } })}
      transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="thz-category-rail-header">
        <div>
          <span className="thz-section-eyebrow">Shop by Category</span>
          <h2 id="cat-rail-title" className="thz-section-title">
            Explore Building Materials
          </h2>
        </div>
        <span className="thz-category-rail-subtitle">
          Direct hub dispatch by division
        </span>
      </div>

      <div className="thz-cat-grid">
        {categories.map((cat) => {
          const liveSubs = (cat.subcategories ?? []).slice(0, 3);
          return (
            <button
              key={cat.id}
              type="button"
              className="thz-cat-card"
              onClick={() => navigateToCategory(cat.slug)}
              aria-label={`Browse category: ${cat.name}`}
            >
              <div className="thz-cat-card-top">
                <div className="thz-cat-icon-box" aria-hidden="true">
                  {getCategoryIcon(cat.slug)}
                </div>
                {cat.subcategories && cat.subcategories.length > 0 ? (
                  <span className="thz-cat-count-pill">
                    {cat.subcategories.length} {cat.subcategories.length === 1 ? 'Type' : 'Types'}
                  </span>
                ) : null}
              </div>
              <div>
                <div className="thz-cat-card-name">{cat.name}</div>
                {liveSubs.length > 0 ? (
                  <div className="thz-cat-sub-chips">
                    {liveSubs.map((sub) => (
                      <span key={sub.id} className="thz-cat-sub-chip">
                        {sub.name}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="thz-cat-card-footer">
                <span>Browse Division</span>
                <FiArrowRight className="thz-cat-arrow" size={15} aria-hidden="true" />
              </div>
            </button>
          );
        })}
      </div>
    </motion.section>
  );
};
