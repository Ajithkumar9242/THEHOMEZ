/**
 * TheHomez Marketplace Structural Footer
 * Multi-column trade navigation, hub compliance, and accessibility standards
 */

import React from 'react';
import {
  FiArrowRight,
  FiCheckCircle,
  FiFileText,
  FiMapPin,
  FiPackage,
  FiShield,
  FiShoppingBag,
  FiTruck,
  FiUser,
} from 'react-icons/fi';
import { useStorefront } from '../../context/StorefrontContext.js';

export const Footer: React.FC = () => {
  const {
    navigateToHome,
    navigateToPlp,
    navigateToCategory,
    navigateToCart,
    navigateToAccount,
    navigateToOrders,
    navigateToAddresses,
    openLocationModal,
  } = useStorefront();

  return (
    <footer className="thz-footer" role="contentinfo">
      <div className="thz-footer-grid">
        {/* About THEHOMEZ */}
        <div className="thz-footer-col thz-footer-brand-col">
          <button
            type="button"
            className="thz-footer-brand-btn"
            onClick={navigateToHome}
            aria-label="TheHomez Home"
          >
            <span className="thz-brand-monogram" aria-hidden="true">
              TH
            </span>
            <span className="thz-footer-brand-name">TheHomez</span>
            <span className="thz-brand-tag">TRADE</span>
          </button>
          <p className="thz-footer-brand-desc">
            Direct-from-hub construction materials marketplace supplying structural steel, certified
            cement, masonry, plumbing, and electrical supplies with GST-compliant invoicing.
          </p>
          <div className="thz-footer-hub-badge">
            <span className="thz-footer-status-dot" aria-hidden="true" />
            <FiMapPin size={14} aria-hidden="true" />
            <span>Bengaluru Regional Fulfillment Network</span>
          </div>
        </div>

        {/* Shop by Category */}
        <div className="thz-footer-col">
          <h3 className="thz-footer-heading">Shop Materials</h3>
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

        {/* Customer Account & Orders */}
        <div className="thz-footer-col">
          <h3 className="thz-footer-heading">Account &amp; Orders</h3>
          <ul className="thz-footer-links-list">
            <li>
              <button type="button" className="thz-footer-link-btn" onClick={navigateToAccount}>
                <FiUser size={14} aria-hidden="true" />
                <span>My Profile</span>
              </button>
            </li>
            <li>
              <button type="button" className="thz-footer-link-btn" onClick={navigateToOrders}>
                <FiPackage size={14} aria-hidden="true" />
                <span>My Orders</span>
              </button>
            </li>
            <li>
              <button type="button" className="thz-footer-link-btn" onClick={navigateToAddresses}>
                <FiMapPin size={14} aria-hidden="true" />
                <span>Saved Addresses</span>
              </button>
            </li>
            <li>
              <button type="button" className="thz-footer-link-btn" onClick={navigateToCart}>
                <FiShoppingBag size={14} aria-hidden="true" />
                <span>My Cart</span>
              </button>
            </li>
          </ul>
        </div>

        {/* Procurement & Delivery */}
        <div className="thz-footer-col">
          <h3 className="thz-footer-heading">Procurement &amp; Delivery</h3>
          <ul className="thz-footer-links-list">
            <li>
              <button type="button" className="thz-footer-link-btn" onClick={openLocationModal}>
                <FiMapPin size={14} aria-hidden="true" />
                <span>Check Delivery PIN</span>
              </button>
            </li>
            <li>
              <span className="thz-footer-static-item">
                <FiTruck size={14} aria-hidden="true" style={{ flexShrink: 0, marginTop: '3px' }} />
                <span>Scheduled jobsite &amp; hub dispatch</span>
              </span>
            </li>
            <li>
              <span className="thz-footer-static-item">
                <FiFileText size={14} aria-hidden="true" style={{ flexShrink: 0, marginTop: '3px' }} />
                <span>GST-exclusive pricing for ITC billing</span>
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
            Direct-from-Hub Building Materials &amp; Construction Supplies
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
