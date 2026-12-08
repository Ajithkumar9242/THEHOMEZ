/**
 * Shared Account Section Navigation Bar
 *
 * Connects `/account` (Account Overview) and `/account/addresses` (Saved Addresses)
 * inside the authenticated Customer App.
 */

import React from 'react';
import { FiMapPin, FiPackage, FiUser } from 'react-icons/fi';
import { useStorefront } from '../../context/StorefrontContext.js';

export interface AccountNavigationProps {
  activeTab: 'overview' | 'addresses' | 'orders';
}

export const AccountNavigation: React.FC<AccountNavigationProps> = ({ activeTab }) => {
  const { navigateToAccount, navigateToAddresses, navigateToOrders } = useStorefront();

  return (
    <nav className="thz-account-nav" aria-label="Account navigation">
      <button
        type="button"
        className={`thz-account-nav-tab${activeTab === 'overview' ? ' active' : ''}`}
        onClick={navigateToAccount}
        aria-current={activeTab === 'overview' ? 'page' : undefined}
      >
        <FiUser size={15} aria-hidden="true" />
        <span>Account Overview</span>
      </button>
      <button
        type="button"
        className={`thz-account-nav-tab${activeTab === 'orders' ? ' active' : ''}`}
        onClick={navigateToOrders}
        aria-current={activeTab === 'orders' ? 'page' : undefined}
      >
        <FiPackage size={15} aria-hidden="true" />
        <span>Order History</span>
      </button>
      <button
        type="button"
        className={`thz-account-nav-tab${activeTab === 'addresses' ? ' active' : ''}`}
        onClick={navigateToAddresses}
        aria-current={activeTab === 'addresses' ? 'page' : undefined}
      >
        <FiMapPin size={15} aria-hidden="true" />
        <span>Saved Addresses</span>
      </button>
    </nav>
  );
};
