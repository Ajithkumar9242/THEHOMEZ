import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ICategoryTreeItem } from '@thehomez/shared-types';
import {
  FiBox,
  FiCheckCircle,
  FiChevronDown,
  FiDroplet,
  FiGrid,
  FiHome,
  FiLayers,
  FiPackage,
  FiShield,
  FiSliders,
  FiTool,
  FiX,
  FiZap,
} from 'react-icons/fi';
import { useStorefront } from '../../context/StorefrontContext.js';

export interface CategorySidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const CORE_CATEGORIES = [
  { slug: 'structural-steel', label: 'Structural Steel', icon: FiTool },
  { slug: 'cement-concrete', label: 'Cement & Concrete', icon: FiLayers },
  { slug: 'masonry-blocks', label: 'Masonry & Bricks', icon: FiBox },
  { slug: 'plumbing-sanitary', label: 'Plumbing & Sanitary', icon: FiDroplet },
  { slug: 'electrical', label: 'Electrical', icon: FiZap },
] as const;

function getCategoryIcon(slug: string) {
  switch (slug) {
    case 'structural-steel':
      return FiTool;
    case 'cement-concrete':
      return FiLayers;
    case 'masonry-blocks':
      return FiBox;
    case 'plumbing':
    case 'plumbing-sanitary':
      return FiDroplet;
    case 'electrical':
    case 'electrical-lighting':
      return FiZap;
    case 'paints-finishes':
    case 'finishes':
      return FiSliders;
    case 'safety-gear':
    case 'waterproofing':
      return FiShield;
    default:
      return FiPackage;
  }
}

export const CategorySidebar: React.FC<CategorySidebarProps> = ({
  mobileOpen,
  onCloseMobile,
}) => {
  const {
    apiClient,
    currentView,
    plpFilters,
    isServiceable,
    navigateToHome,
    navigateToPlp,
    navigateToCategory,
  } = useStorefront();

  const [categories, setCategories] = useState<ICategoryTreeItem[]>([]);
  const [expandedSlugs, setExpandedSlugs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    if (typeof apiClient?.getCategories !== 'function') return;
    void apiClient
      .getCategories()
      .then((res) => {
        if (!cancelled && Array.isArray(res)) {
          setCategories(res);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [apiClient]);

  // Mobile drawer: lock background scroll and handle Escape key
  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileOpen, onCloseMobile]);

  const sidebarCategories = useMemo(() => {
    const coreSlugs = new Set<string>(CORE_CATEGORIES.map((c) => c.slug));
    const base = CORE_CATEGORIES.map((c) => ({
      slug: c.slug,
      label: c.label,
      icon: c.icon,
    }));
    const extras = [...categories]
      .filter((c) => c.isActive && !coreSlugs.has(c.slug))
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((c) => ({
        slug: c.slug,
        label: c.name,
        icon: getCategoryIcon(c.slug),
      }));
    return [...base, ...extras];
  }, [categories]);

  const subcategoriesBySlug = useMemo(() => {
    const map: Record<string, Array<{ id: string; name: string; slug: string }>> = {};
    for (const cat of categories) {
      if (Array.isArray(cat.subcategories) && cat.subcategories.length > 0) {
        map[cat.slug] = cat.subcategories.map((sub) => ({
          id: sub.id,
          name: sub.name,
          slug: sub.slug,
        }));
      }
    }
    return map;
  }, [categories]);

  const toggleExpand = (slug: string) => {
    setExpandedSlugs((prev) => ({ ...prev, [slug]: !prev[slug] }));
  };

  const handleNavAction = (fn: () => void) => {
    fn();
    onCloseMobile();
  };

  return (
    <AnimatePresence>
      {mobileOpen ? (
        <motion.div
          className="thz-drawer-backdrop thz-sidebar-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onCloseMobile();
            }
          }}
        >
          <motion.aside
            className="thz-nav-drawer thz-sidebar-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Category navigation"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="thz-nav-drawer-header">
              <div className="thz-brand-btn">
                <span className="thz-brand-monogram" aria-hidden="true">
                  TH
                </span>
                <span className="thz-brand-wordmark">Categories</span>
              </div>
              <button
                type="button"
                className="thz-icon-btn"
                onClick={onCloseMobile}
                aria-label="Close category navigation"
              >
                <FiX size={18} aria-hidden="true" />
              </button>
            </div>

            <nav className="thz-nav-drawer-body" aria-label="Category Navigation">
              <button
                type="button"
                className={`thz-nav-drawer-item ${currentView === 'home' ? 'active' : ''}`}
                onClick={() => handleNavAction(navigateToHome)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                  <FiHome size={18} aria-hidden="true" />
                  <span>Home</span>
                </span>
              </button>

              <button
                type="button"
                className={`thz-nav-drawer-item ${
                  currentView === 'plp' && !plpFilters.category && !plpFilters.inStockOnly
                    ? 'active'
                    : ''
                }`}
                onClick={() => handleNavAction(() => navigateToPlp({}))}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                  <FiGrid size={18} aria-hidden="true" />
                  <span>All Materials</span>
                </span>
              </button>

              {sidebarCategories.map((cat) => {
                const Icon = cat.icon;
                const subs = subcategoriesBySlug[cat.slug] ?? [];
                const isExpanded = Boolean(expandedSlugs[cat.slug]);
                const isActive = currentView === 'plp' && plpFilters.category === cat.slug;

                return (
                  <div key={cat.slug}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <button
                        type="button"
                        className={`thz-nav-drawer-item ${isActive ? 'active' : ''}`}
                        style={{ flex: 1 }}
                        onClick={() => handleNavAction(() => navigateToCategory(cat.slug))}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                          <Icon size={18} aria-hidden="true" />
                          <span>{cat.label}</span>
                        </span>
                      </button>
                      {subs.length > 0 ? (
                        <button
                          type="button"
                          className="thz-icon-btn"
                          onClick={() => toggleExpand(cat.slug)}
                          aria-label={`Toggle ${cat.label} subcategories`}
                          aria-expanded={isExpanded}
                        >
                          <FiChevronDown
                            size={16}
                            style={{
                              transform: isExpanded ? 'rotate(180deg)' : 'none',
                              transition: 'transform 150ms ease',
                            }}
                            aria-hidden="true"
                          />
                        </button>
                      ) : null}
                    </div>

                    <AnimatePresence initial={false}>
                      {subs.length > 0 && isExpanded ? (
                        <motion.div
                          className="thz-nav-drawer-sublist"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.16, ease: 'easeOut' }}
                        >
                          {subs.map((sub) => (
                            <button
                              key={sub.id}
                              type="button"
                              className="thz-nav-drawer-subitem"
                              onClick={() =>
                                handleNavAction(() =>
                                  navigateToPlp({ category: cat.slug, subcategory: sub.slug }),
                                )
                              }
                            >
                              {sub.name}
                            </button>
                          ))}
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </div>
                );
              })}

              <button
                type="button"
                className={`thz-nav-drawer-item ${
                  currentView === 'plp' && plpFilters.inStockOnly ? 'active' : ''
                }`}
                onClick={() => handleNavAction(() => navigateToPlp({ inStockOnly: true }))}
                disabled={isServiceable !== true}
                title={
                  isServiceable !== true
                    ? 'Enter a serviceable delivery PIN to filter by in-stock'
                    : 'In-Stock in My Area'
                }
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                  <FiCheckCircle size={18} aria-hidden="true" />
                  <span>In-Stock in My Area</span>
                </span>
              </button>
            </nav>
          </motion.aside>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
};
