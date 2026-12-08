import React from 'react';
import { FiGrid, FiHome, FiPackage, FiShoppingBag, FiUser } from 'react-icons/fi';
import { useStorefront } from '../../context/StorefrontContext.js';
import { useOptionalCart } from '../../context/CartContext.js';
import { useOptionalAuthContext } from '../auth/AuthUiContext.js';

export const MobileBottomNav: React.FC = () => {
  const {
    currentView,
    navigateToHome,
    navigateToPlp,
    navigateToOrders,
    navigateToAccount,
    navigateToLogin,
  } = useStorefront();
  const cartCtx = useOptionalCart();
  const auth = useOptionalAuthContext();

  const itemCount = cartCtx?.cart ? cartCtx.cart.totalItemCount : 0;

  const handleCartClick = () => {
    if (cartCtx?.openDrawer) {
      cartCtx.openDrawer();
    } else {
      navigateToHome();
    }
  };

  const handleProtectedNav = (target: () => void, redirectPath: string) => {
    if (auth?.isAuthenticated) {
      target();
    } else {
      navigateToLogin(redirectPath);
    }
  };

  return (
    <nav className="thz-mobile-bottom-nav" aria-label="Mobile bottom navigation">
      <button
        type="button"
        className={`thz-mobile-nav-btn${currentView === 'home' ? ' active' : ''}`}
        onClick={navigateToHome}
        aria-current={currentView === 'home' ? 'page' : undefined}
      >
        <FiHome size={20} aria-hidden="true" />
        <span>Home</span>
      </button>

      <button
        type="button"
        className={`thz-mobile-nav-btn${currentView === 'plp' || currentView === 'pdp' ? ' active' : ''}`}
        onClick={() => navigateToPlp({})}
        aria-current={currentView === 'plp' ? 'page' : undefined}
      >
        <FiGrid size={20} aria-hidden="true" />
        <span>Catalog</span>
      </button>

      <button
        type="button"
        className={`thz-mobile-nav-btn${currentView === 'cart' ? ' active' : ''}`}
        onClick={handleCartClick}
        aria-label={itemCount > 0 ? `Cart (${itemCount} items)` : 'Cart'}
      >
        <FiShoppingBag size={20} aria-hidden="true" />
        {itemCount > 0 ? <span className="thz-mobile-nav-badge">{itemCount}</span> : null}
        <span>Cart</span>
      </button>

      <button
        type="button"
        className={`thz-mobile-nav-btn${currentView === 'orders' || currentView === 'order-detail' ? ' active' : ''}`}
        onClick={() => handleProtectedNav(navigateToOrders, '/account/orders')}
        aria-current={currentView === 'orders' ? 'page' : undefined}
      >
        <FiPackage size={20} aria-hidden="true" />
        <span>Orders</span>
      </button>

      <button
        type="button"
        className={`thz-mobile-nav-btn${currentView === 'account' || currentView === 'addresses' ? ' active' : ''}`}
        onClick={() => handleProtectedNav(navigateToAccount, '/account')}
        aria-current={currentView === 'account' ? 'page' : undefined}
      >
        <FiUser size={20} aria-hidden="true" />
        <span>Account</span>
      </button>
    </nav>
  );
};
