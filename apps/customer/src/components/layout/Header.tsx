/**
 * TheHomez Customer Navigation Header & Masthead
 *
 * Simplified, responsive global header:
 * - Left: Mobile/tablet menu trigger + Logo + compact TRADE badge
 * - Center: Flexible primary search bar with clear button
 * - Right: Delivery PIN pill, ThemeToggle, Profile icon with dropdown, and Cart icon with count badge
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ICategoryTreeItem } from '@thehomez/shared-types';
import {
  FiHome,
  FiLogOut,
  FiMapPin,
  FiMenu,
  FiPackage,
  FiSearch,
  FiShoppingBag,
  FiUser,
  FiX,
} from 'react-icons/fi';
import { useStorefront } from '../../context/StorefrontContext.js';
import { useOptionalCart } from '../../context/CartContext.js';
import { useOptionalAuthContext } from '../auth/AuthUiContext.js';
import { formatDisplayPhone } from '../auth/auth-utils.js';
import { ThemeToggle } from '../ui/ThemeToggle.js';

export interface HeaderProps {
  onOpenCategoryDrawer?: () => void;
  isCategoryDrawerOpen?: boolean;
}

const DEFAULT_NAV_CATEGORIES = [
  { slug: 'structural-steel', name: 'Structural Steel' },
  { slug: 'cement-concrete', name: 'Cement & Concrete' },
  { slug: 'masonry-blocks', name: 'Masonry & Bricks' },
  { slug: 'plumbing-sanitary', name: 'Plumbing & Sanitary' },
  { slug: 'electrical', name: 'Electrical' },
];

export const Header: React.FC<HeaderProps> = ({
  onOpenCategoryDrawer,
  isCategoryDrawerOpen = false,
}) => {
  const {
    apiClient,
    currentView,
    plpFilters,
    pincode,
    serviceArea,
    isServiceable,
    openLocationModal,
    customerSegment,
    navigateToHome,
    navigateToSearch,
    navigateToPlp,
    navigateToCategory,
    navigateToAccount,
    navigateToAddresses,
    navigateToOrders,
    navigateToCart,
  } = useStorefront();

  const auth = useOptionalAuthContext();
  const cartCtx = useOptionalCart();
  const cartItemCount = cartCtx?.cart ? cartCtx.cart.totalItemCount : null;

  const [searchInput, setSearchInput] = useState('');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [fallbackDrawerOpen, setFallbackDrawerOpen] = useState(false);
  const [categories, setCategories] = useState<ICategoryTreeItem[]>([]);
  const profileRef = useRef<HTMLDivElement | null>(null);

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

  const navCategories = useMemo(() => {
    const active = [...categories]
      .filter((c) => c.isActive)
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((c) => ({ slug: c.slug, name: c.name }));
    return active.length > 0 ? active.slice(0, 8) : DEFAULT_NAV_CATEGORIES;
  }, [categories]);

  // Close profile dropdown on Escape or outside click
  useEffect(() => {
    if (!profileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileMenuOpen(false);
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [profileMenuOpen]);

  // Fallback drawer Escape handler when Header is rendered standalone in isolated tests
  useEffect(() => {
    if (!fallbackDrawerOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFallbackDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [fallbackDrawerOpen]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim().length >= 2) {
      navigateToSearch(searchInput.trim());
      setProfileMenuOpen(false);
    }
  };

  const handleSignInClick = () => {
    setProfileMenuOpen(false);
    setFallbackDrawerOpen(false);
    auth?.clearError();
    auth?.openAuthModal();
  };

  const handleLogoutClick = () => {
    if (!auth) return;
    setProfileMenuOpen(false);
    setFallbackDrawerOpen(false);
    void auth.logout();
  };

  const locationPillClass =
    isServiceable === true
      ? 'thz-location-pill serviceable'
      : isServiceable === false
        ? 'thz-location-pill unserviceable'
        : 'thz-location-pill';

  const locationPillText =
    isServiceable === true && pincode && serviceArea
      ? `${pincode} · ${serviceArea.code}`
      : isServiceable === false && pincode
        ? `${pincode} (N/A)`
        : pincode
          ? pincode
          : 'Select PIN';

  const locationAriaLabel =
    isServiceable === true && pincode && serviceArea
      ? `Delivery location: ${pincode} — ${serviceArea.code}. Click to change.`
      : isServiceable === false && pincode
        ? `Delivery location: ${pincode} — Unserviceable. Click to change.`
        : pincode
          ? `Delivery location: ${pincode}. Click to change.`
          : 'Delivery location: Select PIN. Click to change.';

  const cartAriaLabel =
    cartItemCount !== null
      ? `Shopping Cart (${cartItemCount} ${cartItemCount === 1 ? 'item' : 'items'})`
      : 'Shopping Cart';

  const formattedUserPhone = auth?.user?.phone
    ? formatDisplayPhone(auth.user.phone, auth.user.phone.startsWith('+91') ? '+91' : '')
    : '';

  const handleOpenMenu = () => {
    if (onOpenCategoryDrawer) {
      onOpenCategoryDrawer();
    } else {
      setFallbackDrawerOpen(true);
    }
  };

  return (
    <header className="thz-header" role="banner">
      <div className="thz-header-inner thz-header-content">
        <div className="thz-header-left thz-header-brand-cluster">
          <button
            type="button"
            className="thz-menu-trigger thz-mobile-menu-trigger"
            onClick={handleOpenMenu}
            aria-label="Open navigation menu"
            aria-expanded={onOpenCategoryDrawer ? isCategoryDrawerOpen : fallbackDrawerOpen}
            title="Browse categories"
          >
            <FiMenu size={18} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="thz-brand-btn thz-logo"
            onClick={navigateToHome}
            aria-label="TheHomez Home"
            title="TheHomez Home"
          >
            <span className="thz-brand-monogram thz-logo-mark" aria-hidden="true">
              TH
            </span>
            <span className="thz-brand-text-group">
              <span className="thz-brand-wordmark">TheHomez</span>
              <span className="thz-brand-tag thz-logo-badge">TRADE</span>
            </span>
          </button>
        </div>

        {/* Primary Flexible Global Search Bar */}
        <form
          className="thz-search-form"
          onSubmit={handleSearchSubmit}
          role="search"
          aria-label="Search catalog materials"
        >
          <span className="thz-search-icon" aria-hidden="true">
            <FiSearch size={16} />
          </span>
          <input
            type="search"
            className="thz-search-input"
            placeholder="Search structural steel, cement, masonry..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Search materials"
          />
          {searchInput.length > 0 ? (
            <button
              type="button"
              className="thz-search-clear-btn"
              onClick={() => setSearchInput('')}
              aria-label="Clear search"
              title="Clear search"
            >
              <FiX size={16} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="submit"
            className="thz-btn-compact thz-search-button"
            style={{ display: 'none' }}
            aria-label="Submit search"
            disabled={searchInput.trim().length < 2}
          >
            Search
          </button>
        </form>

        {/* Right Header Actions */}
        <div className="thz-header-actions">
          <button
            type="button"
            className={locationPillClass}
            onClick={openLocationModal}
            aria-label={locationAriaLabel}
            title={locationAriaLabel}
          >
            <FiMapPin size={16} aria-hidden="true" />
            <span className="thz-location-pill-text">{locationPillText}</span>
          </button>

          <ThemeToggle />

          {auth?.isAuthenticated && auth.user ? (
            <div className="thz-profile-menu-wrap thz-profile-dropdown-wrap" ref={profileRef}>
              <button
                type="button"
                className="thz-icon-btn thz-account-pill thz-profile-trigger"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                aria-label={`My Account (${formattedUserPhone})`}
                title={`My Account (${formattedUserPhone})`}
              >
                <FiUser size={18} aria-hidden="true" />
              </button>

              <AnimatePresence>
                {profileMenuOpen ? (
                  <motion.div
                    className="thz-profile-dropdown"
                    role="menu"
                    aria-label="Customer account menu"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15 }}
                  >
                    <div className="thz-profile-dropdown-header thz-profile-dropdown-head">
                      <div className="thz-profile-dropdown-title">Signed In</div>
                      <div className="thz-profile-dropdown-phone">{formattedUserPhone}</div>
                      {customerSegment === 'B2B' ? (
                        <span className="thz-brand-tag" style={{ marginTop: '4px', display: 'inline-block' }}>
                          B2B Trade
                        </span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      className="thz-profile-dropdown-item"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        navigateToAccount();
                      }}
                    >
                      <FiUser size={15} aria-hidden="true" />
                      <span>My Profile</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="thz-profile-dropdown-item"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        navigateToOrders();
                      }}
                    >
                      <FiPackage size={15} aria-hidden="true" />
                      <span>My Orders</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="thz-profile-dropdown-item"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        navigateToAddresses();
                      }}
                    >
                      <FiMapPin size={15} aria-hidden="true" />
                      <span>Saved Addresses</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="thz-profile-dropdown-item danger"
                      onClick={handleLogoutClick}
                      disabled={auth.isLoading}
                    >
                      <FiLogOut size={15} aria-hidden="true" />
                      <span>{auth.isLoading ? 'Signing out…' : 'Sign Out'}</span>
                    </button>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          ) : (
            <button
              type="button"
              className="thz-btn-secondary thz-auth-signin-btn"
              onClick={handleSignInClick}
              aria-label="Sign in with phone OTP"
              title="Sign in with phone OTP"
              aria-busy={auth?.isInitializing ?? false}
            >
              <FiUser size={16} aria-hidden="true" />
              <span className="thz-auth-signin-label">Sign In</span>
            </button>
          )}

          <button
            type="button"
            className="thz-cart-header-btn"
            onClick={() => {
              setProfileMenuOpen(false);
              if (cartCtx?.openDrawer) {
                cartCtx.openDrawer();
              } else {
                navigateToCart();
              }
            }}
            aria-label={cartAriaLabel}
            title={cartAriaLabel}
          >
            <FiShoppingBag size={18} aria-hidden="true" />
            {cartItemCount !== null && cartItemCount > 0 ? (
              <span className="thz-cart-count-badge">{cartItemCount}</span>
            ) : null}
          </button>
        </div>
      </div>

      {/* Desktop Horizontal Category Navigation Strip */}
      <nav className="thz-catnav-bar" aria-label="Primary catalog categories">
        <div className="thz-catnav-inner">
          <button
            type="button"
            className={`thz-catnav-link${currentView === 'plp' && !plpFilters.category ? ' active' : ''}`}
            onClick={() => navigateToPlp({})}
          >
            All Materials
          </button>
          {navCategories.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              className={`thz-catnav-link${
                currentView === 'plp' && plpFilters.category === cat.slug ? ' active' : ''
              }`}
              onClick={() => navigateToCategory(cat.slug)}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </nav>

      {/* Fallback mobile drawer when Header is rendered standalone without CategorySidebar */}
      {!onOpenCategoryDrawer && (
        <AnimatePresence>
          {fallbackDrawerOpen && (
            <motion.div
              className="thz-drawer-backdrop thz-mobile-drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => {
                if (e.target === e.currentTarget) setFallbackDrawerOpen(false);
              }}
            >
              <motion.nav
                className="thz-nav-drawer thz-mobile-drawer"
                role="dialog"
                aria-modal="true"
                aria-label="Storefront Menu"
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
              >
                <div className="thz-nav-drawer-header thz-mobile-drawer-header">
                  <span className="thz-brand-btn">
                    <span className="thz-brand-monogram" aria-hidden="true">
                      <FiHome size={16} />
                    </span>
                    <span className="thz-brand-wordmark">TheHomez</span>
                  </span>
                  <button
                    type="button"
                    className="thz-icon-btn thz-mobile-drawer-close"
                    onClick={() => setFallbackDrawerOpen(false)}
                    aria-label="Close navigation menu"
                  >
                    <FiX size={20} aria-hidden="true" />
                  </button>
                </div>
                <div className="thz-nav-drawer-body thz-mobile-drawer-body">
                  <button
                    type="button"
                    className="thz-nav-drawer-item thz-mobile-drawer-link"
                    onClick={() => {
                      setFallbackDrawerOpen(false);
                      navigateToHome();
                    }}
                  >
                    Home
                  </button>
                  <button
                    type="button"
                    className="thz-nav-drawer-item thz-mobile-drawer-link"
                    onClick={() => {
                      setFallbackDrawerOpen(false);
                      navigateToPlp({});
                    }}
                  >
                    All Materials
                  </button>
                </div>
              </motion.nav>
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </header>
  );
};
