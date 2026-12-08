/**
 * Customer Order History View (`/account/orders`)
 *
 * Read-only paginated list of orders belonging to the authenticated customer.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  const { navigateToHome, navigateToPlp, navigateToOrderDetail, navigateToLogin } = useStorefront();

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
        if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError') || (err instanceof Error && err.name === 'AbortError')) {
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
    <div className="thz-account-page">
      <nav className="thz-breadcrumb" aria-label="Breadcrumb">
        <button type="button" className="thz-breadcrumb-btn" onClick={navigateToHome}>
          Storefront
        </button>
        <span aria-hidden="true">/</span>
        <span>Order History</span>
      </nav>

      <AccountNavigation activeTab="orders" />

      <div className="thz-account-header-card">
        <div className="thz-account-header-info">
          <span className="thz-account-kicker">CUSTOMER ORDERS</span>
          <h1 className="thz-account-title">Order History &amp; Tracking</h1>
          <p className="thz-account-subtitle">
            View your placed orders, fulfilment progress, and delivery site details.
          </p>
        </div>

        <div className="thz-orders-filter-bar">
          <label htmlFor="thz-order-status-filter" className="thz-orders-filter-label">
            Status
          </label>
          <select
            id="thz-order-status-filter"
            className="thz-select-input"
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
        <div className="thz-account-card" role="status" aria-live="polite">
          <p>Loading your orders...</p>
        </div>
      ) : errorMessage ? (
        <div className="thz-account-card" role="alert">
          <div className="thz-auth-alert thz-auth-alert-error">
            <span>{errorMessage}</span>
          </div>
          <div className="thz-account-card-actions">
            <button
              type="button"
              className="thz-btn-primary"
              onClick={() => setReloadKey((k) => k + 1)}
            >
              Retry
            </button>
          </div>
        </div>
      ) : !data || data.items.length === 0 ? (
        <div className="thz-account-card">
          <h2 className="thz-account-card-title">No Orders Found</h2>
          <p className="thz-account-card-desc">
            {statusFilter
              ? `You have no orders matching status "${formatStatusLabel(statusFilter)}".`
              : 'You have not placed any orders yet.'}
          </p>
          <div className="thz-account-card-actions">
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
                Browse Construction Materials
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="thz-orders-list" aria-label="Order history list">
            {data.items.map((order: ICustomerOrderListItemDto) => (
              <article key={order.orderNumber} className="thz-account-card thz-order-card">
                <div className="thz-order-card-header">
                  <div>
                    <span className="thz-order-number-label">Order Number</span>
                    <h2 className="thz-order-number">{order.orderNumber}</h2>
                    <p className="thz-order-date">Placed on {formatOrderDate(order.createdAt)}</p>
                  </div>
                  <div className="thz-order-card-status">
                    <span className={getOrderStatusBadgeClass(order.orderStatus)}>
                      {formatStatusLabel(order.orderStatus)}
                    </span>
                    <span className="thz-order-total">{formatPaiseToINR(order.grandTotalPaise)}</span>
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
                    <dd>
                      {order.deliveryCity} ({order.deliveryPincode})
                    </dd>
                  </div>
                  <div className="thz-account-detail-row">
                    <dt>Fulfilment</dt>
                    <dd>
                      {order.fulfilmentUnitCount > 0
                        ? `${order.fulfilmentUnitCount} shipment${order.fulfilmentUnitCount > 1 ? 's' : ''} (${order.fulfilmentStatuses
                            .map((s) => formatStatusLabel(s))
                            .join(', ')})`
                        : 'Pending fulfilment assignment'}
                    </dd>
                  </div>
                </dl>

                <div className="thz-account-card-actions">
                  <button
                    type="button"
                    className="thz-btn-primary"
                    onClick={() => navigateToOrderDetail(order.orderNumber)}
                  >
                    Order Details &amp; Tracking
                  </button>
                </div>
              </article>
            ))}
          </div>

          <div className="thz-pagination-bar" aria-label="Order history pagination">
            <button
              type="button"
              className="thz-btn-secondary"
              disabled={!data.hasPrevPage}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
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
              Next
            </button>
          </div>
        </>
      )}
    </div>
  );
};
