/**
 * Storefront Homepage View (Minimalist Editorial Marketplace)
 *
 * Structure:
 * 1. Serviceability Notice (when PIN is unserviceable)
 * 2. Editorial Hero Carousel
 * 3. Category Discovery Rail (live categories)
 * 4. Featured Building Materials (live products + category filter tabs)
 * 5. Shop by Requirement (live category groupings)
 * 6. Delivery & Serviceability Strip + Quality/Compliance & Commercial Supply
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { ICategoryTreeItem, IStorefrontProductCard } from '@thehomez/shared-types';
import {
  FiArrowRight,
  FiCheckCircle,
  FiFileText,
  FiLayers,
  FiMapPin,
  FiPackage,
  FiShield,
  FiTruck,
} from 'react-icons/fi';
import { useStorefront } from '../context/StorefrontContext.js';
import { HeroCarousel } from '../components/home/HeroCarousel.js';
import { CategoryRail } from '../components/catalog/CategoryRail.js';
import { ProductCard } from '../components/catalog/ProductCard.js';

const REQUIREMENT_DESCRIPTIONS: Record<string, { label: string; summary: string }> = {
  'structural-steel': {
    label: 'Structural Framing & Steel',
    summary: 'Fe 550D TMT rebars, MS sections, and binding wire with mill test certificates.',
  },
  'cement-concrete': {
    label: 'Cement & Concrete',
    summary: 'Fresh-batch OPC 53, PPC, and ready-mix solutions dispatched from regional hubs.',
  },
  'masonry-blocks': {
    label: 'Masonry & Walling',
    summary: 'AAC blocks, solid clay bricks, and mortar mixes for structural and partition walls.',
  },
  'plumbing-sanitary': {
    label: 'Plumbing & Piping',
    summary: 'CPVC, SWR pipes, fittings, and water storage engineered for site pressure specs.',
  },
  plumbing: {
    label: 'Plumbing & Piping',
    summary: 'CPVC, SWR pipes, fittings, and water storage engineered for site pressure specs.',
  },
  electrical: {
    label: 'Electrical & Wiring',
    summary: 'FR copper cabling, conduits, and distribution gear for residential and commercial sites.',
  },
  'electrical-lighting': {
    label: 'Electrical & Wiring',
    summary: 'FR copper cabling, conduits, and distribution gear for residential and commercial sites.',
  },
};

export const HomeView: React.FC = () => {
  const {
    pincode,
    serviceArea,
    isServiceable,
    apiClient,
    navigateToPlp,
    navigateToCategory,
    openLocationModal,
  } = useStorefront();
  const prefersReducedMotion = useReducedMotion();

  const [featured, setFeatured] = useState<IStorefrontProductCard[]>([]);
  const [liveCategories, setLiveCategories] = useState<ICategoryTreeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [activeFilter, setActiveFilter] = useState<string>('all');

  const fetchHomepageData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [productsRes, categoriesRes] = await Promise.all([
        apiClient.listProducts({
          limit: 8,
          sort: 'featured',
          pincode: pincode ?? undefined,
        }),
        apiClient.getCategories().catch(() => [] as ICategoryTreeItem[]),
      ]);
      setFeatured(productsRes.items);
      setLiveCategories(
        [...categoriesRes].sort((a, b) => a.displayOrder - b.displayOrder),
      );
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [apiClient, pincode]);

  useEffect(() => {
    void fetchHomepageData();
  }, [fetchHomepageData]);

  // Build filter tabs dynamically from live categories present, always keeping 'All' first
  const filterTabs = useMemo(() => {
    const base = [{ key: 'all', label: 'All Materials' }];
    const catTabs = liveCategories.slice(0, 5).map((cat) => ({
      key: cat.slug,
      label: cat.name,
    }));
    return [...base, ...catTabs];
  }, [liveCategories]);

  // Reset active filter if the selected category is no longer in the list
  useEffect(() => {
    if (activeFilter !== 'all' && !filterTabs.some((t) => t.key === activeFilter)) {
      setActiveFilter('all');
    }
  }, [activeFilter, filterTabs]);

  const filteredProducts = useMemo(() => {
    if (activeFilter === 'all') {
      return featured;
    }
    return featured.filter(
      (product) =>
        product.category?.slug === activeFilter ||
        product.subcategory?.slug === activeFilter,
    );
  }, [featured, activeFilter]);

  const requirementGroups = useMemo(() => {
    return liveCategories.slice(0, 5).map((cat) => {
      const meta = REQUIREMENT_DESCRIPTIONS[cat.slug];
      return {
        slug: cat.slug,
        name: meta?.label ?? cat.name,
        categoryName: cat.name,
        summary:
          meta?.summary ??
          `Explore verified ${cat.name.toLowerCase()} inventory dispatched from regional hubs.`,
      };
    });
  }, [liveCategories]);

  const canObserveInView = typeof IntersectionObserver !== 'undefined';
  const sectionRevealProps = prefersReducedMotion
    ? {}
    : canObserveInView
      ? {
          initial: { opacity: 0, y: 12 },
          whileInView: { opacity: 1, y: 0 },
          viewport: { once: true, amount: 'some' as const },
          transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const },
        }
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <div className="thz-home-view thz-home-flow">
      {/* Unserviceable Area Notice */}
      {isServiceable === false && pincode && (
        <div className="thz-notice-banner warning" role="status">
          <span>
            <strong>View-Only Mode:</strong> Delivery is not currently active for PIN{' '}
            <strong>{pincode}</strong>. You can browse materials and specifications, or switch to a
            serviceable PIN to enable cart &amp; dispatch.
          </span>
          <button type="button" className="thz-btn-secondary" onClick={openLocationModal}>
            Change PIN
          </button>
        </div>
      )}

      {/* 1. Editorial Architectural Hero Carousel */}
      <HeroCarousel />

      {/* 2. Live Category Discovery Rail */}
      <CategoryRail />

      {/* 3. Featured Building Materials */}
      <motion.section
        className="thz-home-section"
        aria-labelledby="featured-materials-title"
        {...sectionRevealProps}
      >
        <div className="thz-section-header">
          <div>
            <span className="thz-section-eyebrow">Live Hub Inventory</span>
            <h2 id="featured-materials-title" className="thz-section-title">
              Featured Building Materials
            </h2>
          </div>

          <button
            type="button"
            className="thz-section-action-link"
            onClick={() => navigateToPlp({})}
          >
            <span>View All Materials</span>
            <FiArrowRight size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Category Filter Tabs */}
        {filterTabs.length > 1 && (
          <div className="thz-filter-tabs" role="tablist" aria-label="Filter featured materials">
            {filterTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeFilter === tab.key}
                className={`thz-filter-tab${activeFilter === tab.key ? ' active' : ''}`}
                onClick={() => setActiveFilter(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {error ? (
          <div className="thz-notice-banner error" role="alert">
            <span>
              <strong>Unable to load featured materials.</strong>{' '}
              {error instanceof Error ? error.message : 'Please check your connection and retry.'}
            </span>
            <button
              type="button"
              className="thz-btn-secondary"
              onClick={() => void fetchHomepageData()}
            >
              Retry
            </button>
          </div>
        ) : loading ? (
          <div className="thz-product-grid" aria-label="Loading featured materials">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="thz-skeleton-card" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="thz-empty-state">
            <div className="thz-empty-icon" aria-hidden="true">
              <FiPackage size={28} />
            </div>
            <h3>No featured items in this category</h3>
            <p>
              {activeFilter !== 'all'
                ? 'Browse the complete category catalog to view all available SKUs.'
                : 'Try adjusting your delivery PIN or explore our full trade catalog.'}
            </p>
            <div className="thz-empty-actions">
              {activeFilter !== 'all' ? (
                <>
                  <button
                    type="button"
                    className="thz-btn-primary"
                    onClick={() => navigateToCategory(activeFilter)}
                  >
                    Browse Category Catalog
                  </button>
                  <button
                    type="button"
                    className="thz-btn-secondary"
                    onClick={() => setActiveFilter('all')}
                  >
                    Show All Featured
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="thz-btn-primary"
                  onClick={() => navigateToPlp({})}
                >
                  Browse Full Catalog
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="thz-product-grid">
            {filteredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </motion.section>

      {/* 4. Shop by Construction Requirement (backed by live categories) */}
      {requirementGroups.length > 0 && (
        <motion.section
          className="thz-home-section"
          aria-labelledby="requirement-section-title"
          {...sectionRevealProps}
        >
          <div className="thz-section-header">
            <div>
              <span className="thz-section-eyebrow">Project Stages</span>
              <h2 id="requirement-section-title" className="thz-section-title">
                Shop by Construction Requirement
              </h2>
            </div>
          </div>

          <div className="thz-requirement-grid">
            {requirementGroups.map((group) => (
              <button
                key={group.slug}
                type="button"
                className="thz-requirement-card"
                onClick={() => navigateToCategory(group.slug)}
              >
                <div className="thz-requirement-head">
                  <span className="thz-requirement-kicker">
                    <FiLayers size={14} aria-hidden="true" />
                    <span>{group.categoryName}</span>
                  </span>
                  <FiArrowRight className="thz-requirement-arrow" size={16} aria-hidden="true" />
                </div>
                <strong className="thz-requirement-title">{group.name}</strong>
                <p className="thz-requirement-desc">{group.summary}</p>
              </button>
            ))}
          </div>
        </motion.section>
      )}

      {/* 5. Delivery & Serviceability Strip */}
      <motion.section
        className="thz-home-delivery-band"
        aria-label="Delivery PIN serviceability and quality compliance"
        {...sectionRevealProps}
      >
        <div className="thz-home-delivery-inner">
          <div className="thz-home-delivery-copy">
            <span className="thz-section-eyebrow">Site Serviceability</span>
            <h2 className="thz-home-delivery-heading">
              {isServiceable === true && pincode && serviceArea
                ? `Delivering to PIN ${pincode} · ${serviceArea.name} (${serviceArea.code})`
                : isServiceable === false && pincode
                  ? `PIN ${pincode} is outside active delivery coverage`
                  : 'Check delivery availability for your project PIN'}
            </h2>
            <p className="thz-home-delivery-subcopy">
              {isServiceable === true
                ? 'Live partner stock, regional pricing, and dispatch lead times are active for your PIN.'
                : 'Enter your 6-digit site PIN to verify regional hub coverage and accurate landed pricing.'}
            </p>
          </div>
          <div className="thz-home-delivery-actions">
            <button
              type="button"
              className="thz-btn-secondary"
              onClick={openLocationModal}
            >
              <FiMapPin size={15} aria-hidden="true" />
              <span>{pincode ? 'Change Delivery PIN' : 'Set Delivery PIN'}</span>
            </button>
            <button
              type="button"
              className="thz-btn-primary"
              onClick={() => navigateToPlp({})}
            >
              <span>Browse Materials</span>
              <FiArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        <details className="thz-home-compliance-details">
          <summary>Quality Standards, Weighbridge Verification &amp; GST Invoicing</summary>
          <div className="thz-home-compliance-body">
            <p>
              Every dispatch is accompanied by batch-level Mill Test Certificates (MTC) where
              applicable and computerized weighbridge slips for bulk steel and aggregates.
            </p>
            <p>
              All catalog prices are displayed transparent of GST for verified Input Tax Credit
              (ITC) reconciliation on B2B and trade invoices.
            </p>
          </div>
        </details>
      </motion.section>

      {/* 6. Why Source from TheHomez + Commercial Supply */}
      <motion.section
        className="thz-trust-section"
        aria-labelledby="trust-section-title"
        {...sectionRevealProps}
      >
        <div className="thz-section-header">
          <div>
            <span className="thz-section-eyebrow">Trade Assurance</span>
            <h2 id="trust-section-title" className="thz-section-title">
              Built for Reliable Site Procurement
            </h2>
          </div>
        </div>

        <div className="thz-trust-grid">
          <div className="thz-trust-card">
            <div className="thz-trust-icon" aria-hidden="true">
              <FiShield size={22} />
            </div>
            <h3>Verified Material Batches</h3>
            <p>
              Primary steel, BIS-certified cement, and MEP supplies sourced from authorised
              regional distribution hubs.
            </p>
          </div>

          <div className="thz-trust-card">
            <div className="thz-trust-icon" aria-hidden="true">
              <FiFileText size={22} />
            </div>
            <h3>Transparent GST Pricing</h3>
            <p>
              Clear unit pricing per bag, tonne, or length with GST-compliant tax invoicing for
              contractors and builders.
            </p>
          </div>

          <div className="thz-trust-card">
            <div className="thz-trust-icon" aria-hidden="true">
              <FiTruck size={22} />
            </div>
            <h3>Scheduled Site Dispatch</h3>
            <p>
              PIN-level partner inventory verification and dedicated heavy-freight scheduling for
              active construction zones.
            </p>
          </div>
        </div>
      </motion.section>

      <motion.section
        className="thz-b2b-banner"
        aria-labelledby="b2b-banner-title"
        {...sectionRevealProps}
      >
        <div className="thz-b2b-banner-copy">
          <span className="thz-b2b-badge">
            <FiCheckCircle size={13} aria-hidden="true" />
            <span>Commercial Wholesale Rates · Contractor Supply</span>
          </span>
          <h2 id="b2b-banner-title">Planning Multi-Stage Site Deliveries?</h2>
          <p>
            Browse volume-tiered SKUs, save multiple project site addresses, and validate landed
            availability by PIN before checkout.
          </p>
          <div className="thz-b2b-actions">
            <button
              type="button"
              className="thz-hero-btn-primary"
              onClick={() => navigateToPlp({})}
            >
              <span>Explore Trade Catalog</span>
              <FiArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </motion.section>
    </div>
  );
};
