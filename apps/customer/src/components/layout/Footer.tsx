/**
 * TheHomez Marketplace Structural Footer
 * Multi-column trade navigation, hub compliance, and accessibility standards
 */

import React from 'react';
import {
  FiArrowRight,
  FiCheckCircle,
  FiFileText,
  FiHome,
  FiMapPin,
  FiShield,
} from 'react-icons/fi';
import { useStorefront } from '../../context/StorefrontContext.js';

export const Footer: React.FC = () => {
  const {
    navigateToHome,
    navigateToPlp,
    navigateToCategory,
    navigateToAccount,
    navigateToOrders,
    navigateToAddresses,
    openLocationModal,
  } = useStorefront();

  return (
    <footer className="thz-footer" role="contentinfo">
      <div className="thz-footer-grid">
        {/* Brand & Hub Info */}
        <div className="thz-footer-col thz-footer-brand-col">
          <button
            type="button"
            className="thz-footer-brand-btn"
            onClick={navigateToHome}
            aria-label="TheHomez Home"
          >
            <span className="thz-logo-mark" aria-hidden="true">
              <FiHome size={18} />
            </span>
            <span className="thz-footer-brand-name">TheHomez</span>
            <span className="thz-logo-badge">TRADE</span>
          </button>
          <p className="thz-footer-brand-desc">
            Direct-from-hub construction materials marketplace. Supplying primary steel, certified
            cement, masonry, plumbing, and electrical materials across Bengaluru with weighbridge
            guarantee.
          </p>
          <div className="thz-footer-hub-badge">
            <span className="thz-footer-status-dot" aria-hidden="true" />
            <FiMapPin size={14} aria-hidden="true" />
            <span>Bengaluru Central Fulfillment Hub • Active Dispatch</span>
          </div>
        </div>

        {/* Shop by Category */}
        <div className="thz-footer-col">
          <h3 className="thz-footer-heading">Shop by Category</h3>
          <ul className="thz-footer-links-list">
            <li>
              <button
                type="button"
                className="thz-footer-link-btn"
                onClick={() => navigateToCategory('structural-steel')}
              >
                Structural Steel
              </button>
            </li>
            <li>
              <button
                type="button"
                className="thz-footer-link-btn"
                onClick={() => navigateToCategory('cement-concrete')}
              >
                Cement &amp; Concrete
              </button>
            </li>
            <li>
              <button
                type="button"
                className="thz-footer-link-btn"
                onClick={() => navigateToCategory('masonry-blocks')}
              >
                Masonry &amp; Bricks
              </button>
            </li>
            <li>
              <button
                type="button"
                className="thz-footer-link-btn"
                onClick={() => navigateToCategory('plumbing-sanitary')}
              >
                Plumbing &amp; Sanitary
              </button>
            </li>
            <li>
              <button
                type="button"
                className="thz-footer-link-btn"
                onClick={() => navigateToCategory('electrical')}
              >
                Electrical
              </button>
            </li>
            <li>
              <button
                type="button"
                className="thz-footer-link-btn thz-footer-link-accent"
                onClick={() => navigateToPlp({})}
              >
                <span>All Materials</span>
                <FiArrowRight size={14} aria-hidden="true" />
              </button>
            </li>
          </ul>
        </div>

        {/* Account & Orders */}
        <div className="thz-footer-col">
          <h3 className="thz-footer-heading">Account &amp; Orders</h3>
          <ul className="thz-footer-links-list">
            <li>
              <button type="button" className="thz-footer-link-btn" onClick={navigateToAccount}>
                My Profile
              </button>
            </li>
            <li>
              <button type="button" className="thz-footer-link-btn" onClick={navigateToOrders}>
                My Orders
              </button>
            </li>
            <li>
              <button type="button" className="thz-footer-link-btn" onClick={navigateToAddresses}>
                Saved Addresses
              </button>
            </li>
            <li>
              <button type="button" className="thz-footer-link-btn" onClick={openLocationModal}>
                Delivery PIN Serviceability
              </button>
            </li>
          </ul>
        </div>

        {/* Support & Legal */}
        <div className="thz-footer-col">
          <h3 className="thz-footer-heading">Support &amp; Legal</h3>
          <ul className="thz-footer-links-list">
            <li>
              <span className="thz-footer-static-item">
                Bengaluru Regional Fulfillment &amp; Logistics Network
              </span>
            </li>
            <li>
              <span className="thz-footer-pending-item" aria-disabled="true">
                <span>About TheHomez</span>
                <span className="thz-footer-pending-tag">Pending</span>
              </span>
            </li>
            <li>
              <span className="thz-footer-pending-item" aria-disabled="true">
                <span>Terms of Use</span>
                <span className="thz-footer-pending-tag">Pending</span>
              </span>
            </li>
            <li>
              <span className="thz-footer-pending-item" aria-disabled="true">
                <span>Privacy Policy</span>
                <span className="thz-footer-pending-tag">Pending</span>
              </span>
            </li>
          </ul>
        </div>
      </div>

      {/* Bottom Row */}
      <div className="thz-footer-bottom-row">
        <div className="thz-footer-copyright">
          <strong>
            © {new Date().getFullYear()} TheHomez Commercial Marketplace. All rights reserved.
          </strong>
          <p className="thz-footer-subcopy">
            Bengaluru Central Hub • Direct-from-Hub Trade Storefront
          </p>
        </div>
        <div className="thz-footer-compliance-row">
          <span className="thz-compliance-pill">
            <FiShield size={13} aria-hidden="true" />
            <span>BIS Certified Suppliers</span>
          </span>
          <span className="thz-compliance-pill">
            <FiFileText size={13} aria-hidden="true" />
            <span>GST Invoiced</span>
          </span>
          <span className="thz-compliance-pill">
            <FiCheckCircle size={13} aria-hidden="true" />
            <span>WCAG 2.1 AA Accessible</span>
          </span>
        </div>
      </div>
    </footer>
  );
};
