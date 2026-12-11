import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ICategoryTreeItem } from '@thehomez/shared-types';
import {
  FiBox,
  FiCheckCircle,
  FiChevronDown,
  FiChevronLeft,
  FiChevronRight,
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

  const [collapsed, setCollapsed] = useState(false);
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

  const renderSidebarNav = (isDrawer: boolean) => (
    <nav className="thz-sidebar-nav" aria-label="Category Navigation">
      <div className="thz-sidebar-head">
        {!collapsed || isDrawer ? (
          <span className="thz-sidebar-heading">Browse Materials</span>
        ) : (
          <span className="thz-sidebar-heading-mini" aria-hidden="true">
            NAV
          </span>
        )}
        {isDrawer ? (
          <button
            type="button"
            className="thz-sidebar-toggle-btn"
            onClick={onCloseMobile}
            aria-label="Close category navigation"
            title="Close category navigation"
          >
            <FiX size={18} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className="thz-sidebar-toggle-btn"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Expand category sidebar' : 'Collapse category sidebar'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <FiChevronRight size={18} aria-hidden="true" />
            ) : (
              <FiChevronLeft size={18} aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      <ul className="thz-sidebar-list">
        <li>
          <button
            type="button"
            className={`thz-sidebar-item ${currentView === 'home' ? 'active' : ''}`}
            onClick={() => handleNavAction(navigateToHome)}
            title="Home"
          >
            <FiHome size={18} aria-hidden="true" />
            {(!collapsed || isDrawer) && <span>Home</span>}
          </button>
        </li>

        <li>
          <button
            type="button"
            className={`thz-sidebar-item ${
              currentView === 'plp' && !plpFilters.category && !plpFilters.inStockOnly
                ? 'active'
                : ''
            }`}
            onClick={() => handleNavAction(() => navigateToPlp({}))}
            title="All Materials"
          >
            <FiGrid size={18} aria-hidden="true" />
            {(!collapsed || isDrawer) && <span>All Materials</span>}
          </button>
        </li>

        {sidebarCategories.map((cat) => {
          const Icon = cat.icon;
          const subs = subcategoriesBySlug[cat.slug] ?? [];
          const isExpanded = Boolean(expandedSlugs[cat.slug]);
          const isActive = currentView === 'plp' && plpFilters.category === cat.slug;

          return (
            <li key={cat.slug} className="thz-sidebar-group">
              <div className="thz-sidebar-row">
                <button
                  type="button"
                  className={`thz-sidebar-item ${isActive ? 'active' : ''}`}
                  onClick={() => handleNavAction(() => navigateToCategory(cat.slug))}
                  title={cat.label}
                >
                  <Icon size={18} aria-hidden="true" />
                  {(!collapsed || isDrawer) && <span>{cat.label}</span>}
                </button>
                {subs.length > 0 && (!collapsed || isDrawer) ? (
                  <button
                    type="button"
                    className="thz-sidebar-expand-btn"
                    onClick={() => toggleExpand(cat.slug)}
                    aria-label={`Toggle ${cat.label} subcategories`}
                    aria-expanded={isExpanded}
                  >
                    <FiChevronDown
                      size={15}
                      className={isExpanded ? 'thz-chevron-rotated' : ''}
                      aria-hidden="true"
                    />
                  </button>
                ) : null}
              </div>

              <AnimatePresence initial={false}>
                {subs.length > 0 && isExpanded && (!collapsed || isDrawer) ? (
                  <motion.ul
                    className="thz-sidebar-sublist"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                  >
                    {subs.map((sub) => (
                      <li key={sub.id}>
                        <button
                          type="button"
                          className={`thz-sidebar-subitem ${
                            currentView === 'plp' && plpFilters.subcategory === sub.slug
                              ? 'active'
                              : ''
                          }`}
                          onClick={() =>
                            handleNavAction(() =>
                              navigateToPlp({ category: cat.slug, subcategory: sub.slug }),
                            )
                          }
                        >
                          {sub.name}
                        </button>
                      </li>
                    ))}
                  </motion.ul>
                ) : null}
              </AnimatePresence>
            </li>
          );
        })}

        <li>
          <button
            type="button"
            className={`thz-sidebar-item ${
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
            <FiCheckCircle size={18} aria-hidden="true" />
            {(!collapsed || isDrawer) && <span>In-Stock in My Area</span>}
          </button>
        </li>
      </ul>
    </nav>
  );

  return (
    <>
      {/* Persistent Desktop / Tablet Sidebar */}
      <aside
        className={`thz-category-sidebar ${collapsed ? 'is-collapsed' : ''}`}
        aria-label="Storefront category sidebar"
      >
        {renderSidebarNav(false)}
      </aside>

      {/* Mobile Slide-In Drawer */}
      <AnimatePresence>
        {mobileOpen ? (
          <motion.div
            className="thz-sidebar-backdrop"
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
              className="thz-sidebar-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Mobile category navigation"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
            >
              {renderSidebarNav(true)}
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
};
