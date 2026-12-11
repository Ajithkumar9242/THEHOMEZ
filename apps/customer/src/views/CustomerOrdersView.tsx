/**
 * Customer Order History View (`/account/orders`)
 *
 * Read-only paginated list of orders belonging to the authenticated customer.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  FiAlertCircle,
  FiChevronLeft,
  FiChevronRight,
  FiClock,
  FiFilter,
  FiMapPin,
  FiPackage,
  FiRefreshCw,
  FiShoppingBag,
} from 'react-icons/fi';
import {
  ParentOrderStatus,
  formatPaiseToINR,
  type ICustomerOrderListItemDto,
  type ICustomerOrderListResponseDto,
} from '@thehomez/shared-types';
import { useAuth } from '../context/AuthContext.js';
import { useStorefront } from '../context/StorefrontContext.js';
import { OrderApiError, OrderClient } from '../api/order-client.js';
import { AccountNavigation } from '../components/addresses/AccountNavigation.js';
import { ORDERS_ROUTE_PATH } from '../routing/redirect-utils.js';

function formatOrderDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

function formatStatusLabel(status: string): string {
  return status
    .split('_')
    .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
    .join(' ');
}

function getOrderStatusBadgeClass(status: ParentOrderStatus): string {
  switch (status) {
    case ParentOrderStatus.FULFILLED:
      return 'thz-status-badge thz-status-badge-success';
    case ParentOrderStatus.CANCELLED:
    case ParentOrderStatus.FAILED:
      return 'thz-status-badge thz-status-badge-danger';
    case ParentOrderStatus.AWAITING_PAYMENT:
    case ParentOrderStatus.PARTIALLY_FULFILLED:
      return 'thz-status-badge thz-status-badge-warning';
    default:
      return 'thz-status-badge thz-status-badge-info';
  }
}

export const CustomerOrdersView: React.FC = () => {
  const { authorizedFetch } = useAuth();
  const { navigateToHome, navigateToAccount, navigateToPlp, navigateToOrderDetail, navigateToLogin } =
    useStorefront();
  const prefersReducedMotion = useReducedMotion();

  const orderClient = useMemo(
    () => new OrderClient({ fetchWithAuth: authorizedFetch }),
    [authorizedFetch],
  );

  const [page, setPage] = useState<number>(1);
  const [statusFilter, setStatusFilter] = useState<ParentOrderStatus | ''>('');
  const [data, setData] = useState<ICustomerOrderListResponseDto | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState<number>(0);

  const loadOrders = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const result = await orderClient.listOrders(
          {
            page,
            limit: 10,
            ...(statusFilter ? { status: statusFilter } : {}),
          },
          signal,
        );
        if (!signal?.aborted) {
          setData(result);
        }
      } catch (err) {
        if (
          signal?.aborted ||
          (err instanceof DOMException && err.name === 'AbortError') ||
          (err instanceof Error && err.name === 'AbortError')
        ) {
          return;
        }
        if (err instanceof OrderApiError && err.status === 401) {
          navigateToLogin(ORDERS_ROUTE_PATH, { replace: true });
          return;
        }
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load your order history right now.',
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [orderClient, page, statusFilter, navigateToLogin],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadOrders(controller.signal);
    return () => controller.abort();
  }, [loadOrders, reloadKey]);

  const handleStatusChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setStatusFilter(e.target.value as ParentOrderStatus | '');
    setPage(1);
  };

  return (
    <motion.section
      className="thz-account-page"
      aria-labelledby="thz-orders-heading"
      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
    >
      <nav className="thz-breadcrumb-nav" aria-label="Breadcrumb">
        <button type="button" className="thz-breadcrumb-btn" onClick={navigateToHome}>
          Home
        </button>
        <span className="thz-breadcrumb-separator" aria-hidden="true">/</span>
        <button type="button" className="thz-breadcrumb-btn" onClick={navigateToAccount}>
          My Account
        </button>
        <span className="thz-breadcrumb-separator" aria-hidden="true">/</span>
        <span className="thz-breadcrumb-current">My Orders</span>
      </nav>

      <AccountNavigation activeTab="orders" />

      <div className="thz-account-header-card">
        <div>
          <span className="thz-account-kicker">Customer Orders</span>
          <h1 id="thz-orders-heading" className="thz-account-title">
            My Orders
          </h1>
          <p className="thz-account-subtitle">
            View your placed orders, fulfilment progress, and delivery site details.
          </p>
        </div>

        <div className="thz-orders-filter-bar" style={{ marginBottom: 0 }}>
          <label
            htmlFor="thz-order-status-filter"
            className="thz-orders-filter-label"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <FiFilter size={13} aria-hidden="true" />
            <span>Status</span>
          </label>
          <select
            id="thz-order-status-filter"
            className="thz-select-input"
            style={{ width: 'auto', minWidth: '180px' }}
            value={statusFilter}
            onChange={handleStatusChange}
          >
            <option value="">All Statuses</option>
            {Object.values(ParentOrderStatus).map((status) => (
              <option key={status} value={status}>
                {formatStatusLabel(status)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="thz-orders-list" role="status" aria-live="polite" aria-label="Loading your orders">
          {[1, 2].map((i) => (
            <div key={i} className="thz-skeleton-card" style={{ height: '160px' }} />
          ))}
        </div>
      ) : errorMessage ? (
        <div className="thz-notice-banner error" role="alert">
          <FiAlertCircle size={18} aria-hidden="true" style={{ color: 'var(--thz-danger)', flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <strong>Unable to load orders</strong>
            <p style={{ fontSize: '0.875rem', marginTop: '2px' }}>{errorMessage}</p>
          </div>
          <button
            type="button"
            className="thz-btn-primary"
            onClick={() => setReloadKey((k) => k + 1)}
          >
            <FiRefreshCw size={15} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="thz-address-empty-state" role="status">
          <div className="thz-address-empty-icon" aria-hidden="true">
            <FiPackage size={26} />
          </div>
          <h2 className="thz-address-empty-title">No Orders Found</h2>
          <p className="thz-address-empty-copy">
            {statusFilter
              ? `You have no orders matching status "${formatStatusLabel(statusFilter)}".`
              : 'You have not placed any orders yet.'}
          </p>
          <div className="thz-empty-actions">
            {statusFilter ? (
              <button
                type="button"
                className="thz-btn-secondary"
                onClick={() => {
                  setStatusFilter('');
                  setPage(1);
                }}
              >
                Clear Filter
              </button>
            ) : (
              <button
                type="button"
                className="thz-btn-primary"
                onClick={() => navigateToPlp({})}
              >
                <FiShoppingBag size={16} aria-hidden="true" />
                <span>Browse Construction Materials</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="thz-orders-list" aria-label="Order history list">
            {data.items.map((order: ICustomerOrderListItemDto, idx: number) => (
              <motion.article
                key={order.orderNumber}
                className="thz-account-card thz-order-card"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: prefersReducedMotion ? 0 : 0.18,
                  delay: prefersReducedMotion ? 0 : Math.min(idx * 0.04, 0.2),
                }}
              >
                <div className="thz-order-card-header">
                  <div>
                    <span className="thz-order-number-label">Order Number</span>
                    <h2 className="thz-order-number">{order.orderNumber}</h2>
                    <p className="thz-order-date" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <FiClock size={12} aria-hidden="true" />
                      <span>Placed on {formatOrderDate(order.createdAt)}</span>
                    </p>
                  </div>
                  <div className="thz-order-card-status">
                    <span className={getOrderStatusBadgeClass(order.orderStatus)}>
                      {formatStatusLabel(order.orderStatus)}
                    </span>
                    {typeof order.grandTotalPaise === 'number' ? (
                      <span className="thz-order-total">{formatPaiseToINR(order.grandTotalPaise)}</span>
                    ) : null}
                  </div>
                </div>

                <dl className="thz-order-meta-grid">
                  <div className="thz-account-detail-row">
                    <dt>Items</dt>
                    <dd>{order.itemCount}</dd>
                  </div>
                  <div className="thz-account-detail-row">
                    <dt>Payment Status</dt>
                    <dd>{formatStatusLabel(order.paymentStatus)}</dd>
                  </div>
                  <div className="thz-account-detail-row">
                    <dt>Delivery Location</dt>
                    <dd style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <FiMapPin size={13} aria-hidden="true" />
                      <span>{`${order.deliveryCity} (${order.deliveryPincode})`}</span>
                    </dd>
                  </div>
                  <div className="thz-account-detail-row">
                    <dt>Fulfilment</dt>
                    <dd style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <FiPackage size={13} aria-hidden="true" />
                      <span>
                        {order.fulfilmentUnitCount > 0
                          ? `${order.fulfilmentUnitCount} shipment${order.fulfilmentUnitCount > 1 ? 's' : ''} (${order.fulfilmentStatuses
                              .map((s) => formatStatusLabel(s))
                              .join(', ')})`
                          : 'Pending fulfilment assignment'}
                      </span>
                    </dd>
                  </div>
                </dl>

                <div className="thz-account-card-actions">
                  <button
                    type="button"
                    className="thz-btn-primary"
                    onClick={() => navigateToOrderDetail(order.orderNumber)}
                  >
                    <span>Order Details &amp; Tracking</span>
                    <FiChevronRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </motion.article>
            ))}
          </div>

          <div className="thz-pagination-bar" aria-label="Order history pagination">
            <button
              type="button"
              className="thz-btn-secondary"
              disabled={!data.hasPrevPage}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <FiChevronLeft size={15} aria-hidden="true" />
              <span>Previous</span>
            </button>
            <span className="thz-pagination-info">
              Page {data.page} of {data.totalPages} ({data.total} order{data.total === 1 ? '' : 's'})
            </span>
            <button
              type="button"
              className="thz-btn-secondary"
              disabled={!data.hasNextPage}
              onClick={() => setPage((p) => p + 1)}
            >
              <span>Next</span>
              <FiChevronRight size={15} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </motion.section>
  );
};
