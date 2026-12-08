/**
 * Slide-over Customer Cart Drawer
 *
 * Reusable accessible drawer supporting both guest and authenticated carts:
 * - Opens from Header cart button (`CartContext.openDrawer`)
 * - Closes via close button, backdrop click, or Escape key
 * - Prevents background scroll and traps keyboard focus while open
 * - Displays server-authoritative item prices, line subtotals, and material subtotal
 * - Supports exact BigInt quantity stepping and item removal
 * - Provides loading, error + retry, empty state, "View Full Cart", and "Proceed to Checkout"
 */

import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FiMinus, FiPlus, FiShoppingBag, FiTrash2, FiX } from 'react-icons/fi';
import { formatPaiseToINR, type ICartItemDto } from '@thehomez/shared-types';
import { useOptionalCart } from '../../context/CartContext.js';
import { useStorefront } from '../../context/StorefrontContext.js';
import { useOptionalAuthContext } from '../auth/AuthUiContext.js';
import {
  buildConstraintsFromCartItem,
  stepExactQuantity,
  validateCartQuantity,
} from './cart-quantity.utils.js';

interface DrawerItemProps {
  item: ICartItemDto;
  isPending: boolean;
  isCartBusy: boolean;
  onStepQuantity: (itemId: string, nextQty: string) => void;
  onRemove: (itemId: string) => void;
  onNavigateProduct: (slug: string) => void;
}

const CartDrawerItem: React.FC<DrawerItemProps> = ({
  item,
  isPending,
  isCartBusy,
  onStepQuantity,
  onRemove,
  onNavigateProduct,
}) => {
  const rowBusy = isPending || isCartBusy;
  const constraints = buildConstraintsFromCartItem(item);
  const decrementCandidate = stepExactQuantity(item.quantity, constraints, -1);
  const incrementCandidate = stepExactQuantity(item.quantity, constraints, 1);
  const canDecrement =
    !rowBusy &&
    decrementCandidate !== item.quantity &&
    validateCartQuantity(decrementCandidate, constraints).isValid;
  const canIncrement =
    !rowBusy &&
    incrementCandidate !== item.quantity &&
    validateCartQuantity(incrementCandidate, constraints).isValid;

  const variantAttrs = item.variantAttributes
    ? Object.entries(item.variantAttributes).slice(0, 3)
    : [];

  return (
    <li className={`thz-drawer-item${item.itemStatus !== 'VALID' ? ' has-issue' : ''}`}>
      <div className="thz-drawer-item-media">
        {item.imageUrl ? (
          <img src={item.imageUrl} alt={item.title} className="thz-drawer-item-img" />
        ) : (
          <div className="thz-drawer-item-placeholder" aria-hidden="true">
            {item.brand?.slice(0, 3).toUpperCase() || 'MAT'}
          </div>
        )}
      </div>

      <div className="thz-drawer-item-body">
        <div className="thz-drawer-item-head">
          <button
            type="button"
            className="thz-drawer-item-title"
            onClick={() => onNavigateProduct(item.slug)}
          >
            {item.title}
          </button>
          <button
            type="button"
            className="thz-drawer-remove-btn"
            onClick={() => onRemove(item.itemId)}
            disabled={rowBusy}
            aria-label={`Remove ${item.title} from cart`}
          >
            {isPending ? '…' : <FiTrash2 size={14} aria-hidden="true" />}
          </button>
        </div>

        <div className="thz-drawer-item-meta">
          <span>{item.brand}</span>
          {item.variantTitle ? <span>· {item.variantTitle}</span> : null}
          {variantAttrs.map(([k, v]) => (
            <span key={k}>· {k}: {v}</span>
          ))}
        </div>

        {item.itemStatus !== 'VALID' ? (
          <p className="thz-drawer-item-issue" role="status">
            {item.itemStatus === 'OUT_OF_STOCK_IN_AREA'
              ? 'Currently out of stock in this PIN'
              : item.itemStatus === 'UNSERVICEABLE_AREA'
                ? 'Outside delivery area'
                : 'Needs review in full cart'}
          </p>
        ) : null}

        <div className="thz-drawer-item-footer">
          <div className="thz-drawer-qty-group" role="group" aria-label={`Quantity for ${item.title}`}>
            <button
              type="button"
              className="thz-drawer-step-btn"
              onClick={() => onStepQuantity(item.itemId, decrementCandidate)}
              disabled={!canDecrement}
              aria-label={`Decrease quantity of ${item.title}`}
            >
              <FiMinus size={14} aria-hidden="true" />
            </button>
            <span className="thz-drawer-qty-value">
              {item.quantity} {item.unitCode}
            </span>
            <button
              type="button"
              className="thz-drawer-step-btn"
              onClick={() => onStepQuantity(item.itemId, incrementCandidate)}
              disabled={!canIncrement}
              aria-label={`Increase quantity of ${item.title}`}
            >
              <FiPlus size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="thz-drawer-item-price">
            <strong>
              {item.lineSubtotalPaise !== null
                ? formatPaiseToINR(item.lineSubtotalPaise)
                : 'Unavailable'}
            </strong>
            {item.unitPricePaise !== null ? (
              <span>
                {formatPaiseToINR(item.unitPricePaise)} / {item.unitCode}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  );
};

export const CartDrawer: React.FC = () => {
  const cartCtx = useOptionalCart();
  const auth = useOptionalAuthContext();
  const {
    pincode,
    navigateToCart,
    navigateToCheckout,
    navigateToPlp,
    navigateToProduct,
  } = useStorefront();

  const drawerRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const isDrawerOpen = Boolean(cartCtx?.isDrawerOpen);

  useEffect(() => {
    if (!isDrawerOpen) {
      return;
    }

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cartCtx?.closeDrawer();
        return;
      }

      if (e.key === 'Tab' && drawerRef.current) {
        const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;

        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isDrawerOpen, cartCtx]);

  if (!cartCtx) {
    return null;
  }

  const {
    cart,
    isLoading,
    error,
    notice,
    isMutatingCart,
    pendingItemIds,
    pendingMigrationToken,
    closeDrawer,
    retryGuestCartMigration,
    loadCart,
    updateItemQuantity,
    removeItem,
    clearError,
    clearNotice,
  } = cartCtx;

  const isBusy = isMutatingCart || isLoading || Object.keys(pendingItemIds).length > 0;

  const handleStepQuantity = (itemId: string, nextQty: string) => {
    void updateItemQuantity(itemId, nextQty).catch(() => undefined);
  };

  const handleRemove = (itemId: string) => {
    void removeItem(itemId).catch(() => undefined);
  };

  const handleViewFullCart = () => {
    closeDrawer();
    navigateToCart();
  };

  const handleProceedToCheckout = () => {
    closeDrawer();
    if (cart?.isValidForCheckout) {
      navigateToCheckout();
    } else {
      navigateToCart();
    }
  };

  const handleBrowseMaterials = () => {
    closeDrawer();
    navigateToPlp({});
  };

  const handleNavigateProduct = (slug: string) => {
    closeDrawer();
    navigateToProduct(slug);
  };

  return (
    <AnimatePresence>
      {isDrawerOpen ? (
        <motion.div
          className="thz-drawer-backdrop"
          role="presentation"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              closeDrawer();
            }
          }}
        >
          <motion.div
            ref={drawerRef}
            className="thz-cart-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="thz-cart-drawer-title"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <header className="thz-drawer-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <FiShoppingBag size={20} aria-hidden="true" style={{ color: 'var(--thz-primary)' }} />
                <div>
                  <h2 id="thz-cart-drawer-title" className="thz-drawer-title">
                    Shopping Cart
                  </h2>
                  {cart ? (
                    <p className="thz-drawer-subtitle">
                      {cart.totalItemCount} {cart.totalItemCount === 1 ? 'item' : 'items'}
                      {cart.ownerType === 'GUEST' ? ' · Guest Cart' : ''}
                    </p>
                  ) : null}
                </div>
              </div>

              <button
                ref={closeButtonRef}
                type="button"
                className="thz-drawer-close-btn"
                onClick={closeDrawer}
                aria-label="Close cart drawer"
              >
                <FiX size={20} aria-hidden="true" />
              </button>
            </header>

        <div className="thz-drawer-body">
          {error ? (
            <div className="thz-account-error-banner" role="alert">
              <div>
                <strong>Cart Error:</strong> <span>{error}</span>
              </div>
              <div className="thz-cart-error-actions">
                <button
                  type="button"
                  className="thz-btn-secondary thz-btn-compact"
                  onClick={() => {
                    if (pendingMigrationToken) {
                      void retryGuestCartMigration();
                    } else {
                      void loadCart({ syncPincodeIfSet: pincode });
                    }
                  }}
                  disabled={isLoading}
                >
                  {pendingMigrationToken ? 'Retry Merge' : 'Retry'}
                </button>
                <button
                  type="button"
                  className="thz-notice-dismiss"
                  onClick={clearError}
                  aria-label="Dismiss error"
                >
                  ×
                </button>
              </div>
            </div>
          ) : null}

          {notice ? (
            <div className="thz-cart-notice-banner" role="status" aria-live="polite">
              <span>{notice}</span>
              <button
                type="button"
                className="thz-notice-dismiss"
                onClick={clearNotice}
                aria-label="Dismiss notice"
              >
                ×
              </button>
            </div>
          ) : null}

          {isLoading && !cart ? (
            <div className="thz-drawer-loading" role="status" aria-label="Loading cart items">
              <div className="thz-skeleton-card thz-cart-skeleton-row" />
              <div className="thz-skeleton-card thz-cart-skeleton-row" />
            </div>
          ) : null}

          {!isLoading && !cart && error ? (
            <div className="thz-drawer-empty">
              <p>Unable to load your cart right now.</p>
              <button
                type="button"
                className="thz-btn-primary"
                onClick={() => void loadCart({ syncPincodeIfSet: pincode })}
              >
                Retry Loading Cart
              </button>
            </div>
          ) : null}

          {cart && cart.items.length === 0 ? (
            <div className="thz-drawer-empty">
              <h3>Your cart is empty</h3>
              <p>Add cement, steel, or construction materials to see live pricing.</p>
              <button type="button" className="thz-btn-primary" onClick={handleBrowseMaterials}>
                Browse Materials
              </button>
            </div>
          ) : null}

          {cart && cart.items.length > 0 ? (
            <ul className="thz-drawer-items" aria-label="Cart items">
              {cart.items.map((item) => (
                <CartDrawerItem
                  key={item.itemId}
                  item={item}
                  isPending={Boolean(pendingItemIds[item.itemId])}
                  isCartBusy={isMutatingCart}
                  onStepQuantity={handleStepQuantity}
                  onRemove={handleRemove}
                  onNavigateProduct={handleNavigateProduct}
                />
              ))}
            </ul>
          ) : null}
        </div>

        <footer className="thz-drawer-footer">
          {cart && cart.items.length > 0 ? (
            <>
              <div className="thz-drawer-subtotal-row">
                <span>Material Subtotal ({cart.currency})</span>
                <strong>{formatPaiseToINR(cart.materialSubtotalPaise)}</strong>
              </div>
              <p className="thz-drawer-tax-note">
                GST-exclusive net pricing. Delivery charges are excluded.
              </p>
              {!auth?.isAuthenticated ? (
                <p className="thz-drawer-guest-note">
                  Guest cart saved in this browser. Sign in with OTP to proceed to checkout.
                </p>
              ) : null}
            </>
          ) : null}

          <div className="thz-drawer-actions">
            <button type="button" className="thz-btn-secondary" onClick={handleViewFullCart}>
              View Full Cart
            </button>
            {cart && cart.items.length > 0 ? (
              <button
                type="button"
                className="thz-btn-primary"
                onClick={handleProceedToCheckout}
                disabled={isBusy}
              >
                {cart.isValidForCheckout ? 'Proceed to Checkout' : 'Review & Validate Cart'}
              </button>
            ) : null}
          </div>
        </footer>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
};
