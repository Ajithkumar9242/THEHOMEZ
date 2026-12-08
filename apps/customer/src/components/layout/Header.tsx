/**
 * TheHomez Customer Navigation Header & Masthead
 *
 * Implements:
 * - Brand logo linking to Home
 * - Search bar with accessible >= 44x44px touch targets
 * - Persistent Delivery PIN indicator pill with tri-state status
 * - Customer OTP Authentication actions (Sign In / Account / Sign Out)
 */

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  FiCheckCircle,
  FiChevronRight,
  FiHome,
  FiLogOut,
  FiMapPin,
  FiMenu,
  FiPackage,
  FiSearch,
  FiShield,
  FiShoppingBag,
  FiUser,
  FiX,
} from 'react-icons/fi';
import { useStorefront } from '../../context/StorefrontContext.js';
import { useOptionalCart } from '../../context/CartContext.js';
import { useOptionalAuthContext } from '../auth/AuthUiContext.js';
import { formatDisplayPhone } from '../auth/auth-utils.js';
import { ThemeToggle } from '../ui/ThemeToggle.js';

const HEADER_CATEGORIES = [
  { slug: 'structural-steel', label: 'Structural Steel' },
  { slug: 'cement-concrete', label: 'Cement & Concrete' },
  { slug: 'masonry-blocks', label: 'Masonry & Bricks' },
  { slug: 'plumbing-sanitary', label: 'Plumbing & Sanitary' },
  { slug: 'electrical', label: 'Electrical' },
];

export const Header: React.FC = () => {
  const {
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
    currentView,
    plpFilters,
  } = useStorefront();

  const auth = useOptionalAuthContext();
  const cartCtx = useOptionalCart();
  const cartItemCount = cartCtx?.cart ? cartCtx.cart.totalItemCount : null;

  const [searchInput, setSearchInput] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim().length >= 2) {
      navigateToSearch(searchInput.trim());
      setMobileMenuOpen(false);
    }
  };

  const handleSignInClick = () => {
    setMobileMenuOpen(false);
    auth?.clearError();
    auth?.openAuthModal();
  };

  const handleLogoutClick = () => {
    if (!auth) return;
    setMobileMenuOpen(false);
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
      ? `${pincode} — ${serviceArea.code}`
      : isServiceable === false && pincode
        ? `${pincode} — Unserviceable`
        : 'Select Delivery PIN';

  const formattedUserPhone = auth?.user?.phone
    ? formatDisplayPhone(auth.user.phone, auth.user.phone.startsWith('+91') ? '+91' : '')
    : '';

  return (
    <header className="thz-header" role="banner">
      {/* Top Announcement Utility Bar */}
      <div className="thz-top-announcement">
        <div className="thz-top-announcement-inner">
          <div className="thz-top-badge">
            <span className="thz-top-tag">TRADE DISPATCH</span>
            <span>Direct-from-Hub Construction Materials Across Bengaluru</span>
          </div>
          <div className="thz-top-links">
            <span className="thz-top-link-item">
              <FiCheckCircle size={13} aria-hidden="true" />
              <span>Weighbridge Slips Guaranteed</span>
            </span>
            <span className="thz-top-divider" aria-hidden="true">·</span>
            <span className="thz-top-link-item">
              <FiShield size={13} aria-hidden="true" />
              <span>Mill Test Certificates (MTC)</span>
            </span>
            <span className="thz-top-divider" aria-hidden="true">·</span>
            <span className="thz-top-link-item">Direct Jobsite Offloading</span>
          </div>
        </div>
      </div>

      <div className="thz-header-content">
        <div className="thz-header-brand-cluster">
          <button
            type="button"
            className="thz-mobile-menu-trigger"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            <FiMenu size={20} aria-hidden="true" />
          </button>

          {/* Brand Logo */}
          <button
            type="button"
            className="thz-logo"
            onClick={navigateToHome}
            aria-label="TheHomez Home"
          >
            <span className="thz-logo-mark" aria-hidden="true">
              <FiHome size={18} />
            </span>
            <span>TheHomez</span>
            <span className="thz-logo-badge">TRADE HUB</span>
          </button>
        </div>

        {/* Global Search Bar */}
        <form
          className="thz-search-form"
          onSubmit={handleSearchSubmit}
          role="search"
          aria-label="Search catalog materials"
        >
          <span className="thz-search-icon" aria-hidden="true">
            <FiSearch size={17} />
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
            >
              <FiX size={16} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="submit"
            className="thz-search-button"
            aria-label="Submit search"
            disabled={searchInput.trim().length < 2}
          >
            Search
          </button>
        </form>

        {/* Header Actions */}
        <div className="thz-header-actions">
          {/* Location / PIN Pill */}
          <button
            type="button"
            className={locationPillClass}
            onClick={openLocationModal}
            aria-label={`Delivery location: ${locationPillText}. Click to change.`}
          >
            <FiMapPin size={16} aria-hidden="true" />
            <span>{locationPillText}</span>
          </button>

          <ThemeToggle />

          {/* Customer Authentication Controls */}
          {auth?.isAuthenticated && auth.user ? (
            <div className="thz-auth-header-group" role="group" aria-label="Customer account">
              {customerSegment === 'B2B' ? (
                <span className="thz-segment-badge b2b" title="Verified B2B Contractor pricing">
                  B2B
                </span>
              ) : null}
              <button
                type="button"
                className="thz-account-pill"
                onClick={navigateToAccount}
                aria-label={`My Account (${formattedUserPhone})`}
              >
                <FiUser size={16} aria-hidden="true" />
                <span>{formattedUserPhone}</span>
              </button>
              <button
                type="button"
                className="thz-account-pill thz-desktop-only-action"
                onClick={navigateToOrders}
                aria-label="Order History"
                title="Orders"
              >
                <FiPackage size={15} aria-hidden="true" />
                <span>Orders</span>
              </button>
              <button
                type="button"
                className="thz-logout-btn thz-desktop-only-action"
                onClick={handleLogoutClick}
                disabled={auth.isLoading}
                aria-label="Sign out"
                title="Sign Out"
              >
                <FiLogOut size={15} aria-hidden="true" />
                <span>{auth.isLoading ? 'Signing out…' : 'Sign Out'}</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="thz-auth-signin-btn"
              onClick={handleSignInClick}
              aria-label="Sign in with phone OTP"
              aria-busy={auth?.isInitializing ?? false}
            >
              <FiUser size={16} aria-hidden="true" />
              <span>Sign In</span>
            </button>
          )}

          {/* Shopping Cart Entry */}
          <button
            type="button"
            className="thz-cart-header-btn"
            onClick={() => {
              if (cartCtx?.openDrawer) {
                cartCtx.openDrawer();
              } else {
                navigateToCart();
              }
            }}
            aria-label={
              cartItemCount !== null
                ? `Shopping Cart (${cartItemCount} ${cartItemCount === 1 ? 'item' : 'items'})`
                : 'Shopping Cart'
            }
          >
            <FiShoppingBag size={18} aria-hidden="true" />
            <span className="thz-cart-header-label">Cart</span>
            {cartItemCount !== null && cartItemCount > 0 ? (
              <span className="thz-cart-count-badge">{cartItemCount}</span>
            ) : null}
          </button>
        </div>
      </div>

      {/* Category & Storefront Navigation Bar */}
      <nav className="thz-nav-bar" aria-label="Storefront Navigation">
        <ul className="thz-nav-list">
          <li>
            <button
              type="button"
              className={`thz-nav-item ${currentView === 'home' ? 'active' : ''}`}
              onClick={navigateToHome}
              aria-label="Navigate to Home"
            >
              Home
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`thz-nav-item ${currentView === 'plp' && !plpFilters.category && !plpFilters.inStockOnly ? 'active' : ''}`}
              onClick={() => navigateToPlp({})}
              aria-label="Browse All Materials"
            >
              All Materials
            </button>
          </li>
          {HEADER_CATEGORIES.map((cat) => (
            <li key={cat.slug}>
              <button
                type="button"
                className={`thz-nav-item ${currentView === 'plp' && plpFilters.category === cat.slug ? 'active' : ''}`}
                onClick={() => navigateToCategory(cat.slug)}
              >
                {cat.label}
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              className={`thz-nav-item ${currentView === 'plp' && plpFilters.inStockOnly ? 'active' : ''}`}
              onClick={() => navigateToPlp({ inStockOnly: true })}
              disabled={isServiceable !== true}
              aria-label="Browse In-Stock Materials"
              title={
                isServiceable !== true
                  ? 'Enter a serviceable delivery PIN to filter by in-stock'
                  : 'In-stock materials in your area'
              }
            >
              In-Stock in My Area
            </button>
          </li>
        </ul>
      </nav>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen ? (
          <motion.div
            className="thz-mobile-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.aside
              className="thz-mobile-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Storefront Menu"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="thz-mobile-drawer-header">
                <span className="thz-mobile-drawer-title">TheHomez Menu</span>
                <button
                  type="button"
                  className="thz-close-btn"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                >
                  <FiX size={20} aria-hidden="true" />
                </button>
              </div>

              <div className="thz-mobile-drawer-body">
                <button
                  type="button"
                  className="thz-mobile-drawer-location"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openLocationModal();
                  }}
                >
                  <FiMapPin size={16} aria-hidden="true" />
                  <span>{locationPillText}</span>
                  <FiChevronRight size={16} aria-hidden="true" />
                </button>

                <div className="thz-mobile-drawer-section">
                  <p className="thz-mobile-drawer-label">Shop by Division</p>
                  <button
                    type="button"
                    className="thz-mobile-drawer-link"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigateToPlp({});
                    }}
                  >
                    <span>All Construction Materials</span>
                    <FiChevronRight size={16} aria-hidden="true" />
                  </button>
                  {HEADER_CATEGORIES.map((cat) => (
                    <button
                      key={cat.slug}
                      type="button"
                      className="thz-mobile-drawer-link"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        navigateToCategory(cat.slug);
                      }}
                    >
                      <span>{cat.label}</span>
                      <FiChevronRight size={16} aria-hidden="true" />
                    </button>
                  ))}
                </div>

                <div className="thz-mobile-drawer-section">
                  <p className="thz-mobile-drawer-label">Account</p>
                  {auth?.isAuthenticated && auth.user ? (
                    <>
                      <button
                        type="button"
                        className="thz-mobile-drawer-link"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          navigateToAccount();
                        }}
                      >
                        <span>My Profile ({formattedUserPhone})</span>
                        <FiChevronRight size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="thz-mobile-drawer-link"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          navigateToOrders();
                        }}
                      >
                        <span>Order History</span>
                        <FiChevronRight size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="thz-mobile-drawer-link"
                        onClick={() => {
                          setMobileMenuOpen(false);
                          navigateToAddresses();
                        }}
                      >
                        <span>Saved Delivery Addresses</span>
                        <FiChevronRight size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="thz-mobile-drawer-link danger"
                        onClick={handleLogoutClick}
                      >
                        <span>Sign Out</span>
                        <FiLogOut size={16} aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="thz-btn-primary"
                      style={{ width: '100%' }}
                      onClick={handleSignInClick}
                    >
                      Sign In with Phone OTP
                    </button>
                  )}
                </div>
              </div>
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </header>
  );
};
