/**
 * Customer Order Detail & Tracking View (`/account/orders/:orderNumber`)
 *
 * Displays customer-safe parent order summary, ordered items, payment status,
 * fulfilment units, partner display names, delivery site snapshot, and
 * actual recorded status timestamps without fabricating tracking milestones.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DeliveryMode,
  FulfilmentStatus,
  ParentOrderStatus,
  formatPaiseToINR,
  type ICustomerOrderDetailDto,
} from '@thehomez/shared-types';
import { useAuth } from '../context/AuthContext.js';
import { useStorefront } from '../context/StorefrontContext.js';
import { OrderApiError, OrderClient } from '../api/order-client.js';
import { AccountNavigation } from '../components/addresses/AccountNavigation.js';
import { buildOrderDetailPath } from '../routing/redirect-utils.js';

export interface CustomerOrderDetailViewProps {
  orderNumber: string | null;
}

function formatDateTime(iso: string): string {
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

function getDeliveryModeLabel(mode: DeliveryMode): string {
  return mode === DeliveryMode.PLATFORM_MANAGED ? 'Platform Managed' : 'Partner Managed';
}

function getFulfilmentBadgeClass(status: FulfilmentStatus): string {
  switch (status) {
    case FulfilmentStatus.DELIVERED:
      return 'thz-status-badge thz-status-badge-success';
    case FulfilmentStatus.CANCELLED:
    case FulfilmentStatus.FAILED_DELIVERY:
    case FulfilmentStatus.REJECTED:
    case FulfilmentStatus.RETURNED:
      return 'thz-status-badge thz-status-badge-danger';
    case FulfilmentStatus.DISPATCHED:
    case FulfilmentStatus.READY_FOR_DISPATCH:
      return 'thz-status-badge thz-status-badge-warning';
    default:
      return 'thz-status-badge thz-status-badge-info';
  }
}

function getOrderBadgeClass(status: ParentOrderStatus): string {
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

export const CustomerOrderDetailView: React.FC<CustomerOrderDetailViewProps> = ({ orderNumber }) => {
  const { authorizedFetch } = useAuth();
  const { navigateToHome, navigateToOrders, navigateToLogin } = useStorefront();

  const orderClient = useMemo(
    () => new OrderClient({ fetchWithAuth: authorizedFetch }),
    [authorizedFetch],
  );

  const [order, setOrder] = useState<ICustomerOrderDetailDto | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorState, setErrorState] = useState<{ message: string; isNotFound: boolean } | null>(
    null,
  );
  const [reloadKey, setReloadKey] = useState<number>(0);

  const loadOrder = useCallback(
    async (signal?: AbortSignal) => {
      if (!orderNumber) {
        setIsLoading(false);
        setErrorState({ message: 'Order number is missing.', isNotFound: true });
        return;
      }

      setIsLoading(true);
      setErrorState(null);
      try {
        const result = await orderClient.getOrderDetail(orderNumber, signal);
        if (!signal?.aborted) {
          setOrder(result);
        }
      } catch (err) {
        if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError') || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        if (err instanceof OrderApiError && err.status === 401) {
          navigateToLogin(buildOrderDetailPath(orderNumber), { replace: true });
          return;
        }
        setErrorState({
          message:
            err instanceof Error ? err.message : 'Unable to load order details right now.',
          isNotFound: err instanceof OrderApiError && err.status === 404,
        });
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [orderClient, orderNumber, navigateToLogin],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadOrder(controller.signal);
    return () => controller.abort();
  }, [loadOrder, reloadKey]);

  return (
    <div className="thz-account-page">
      <nav className="thz-breadcrumb" aria-label="Breadcrumb">
        <button type="button" className="thz-breadcrumb-btn" onClick={navigateToHome}>
          Storefront
        </button>
        <span aria-hidden="true">/</span>
        <button type="button" className="thz-breadcrumb-btn" onClick={navigateToOrders}>
          Order History
        </button>
        <span aria-hidden="true">/</span>
        <span>{orderNumber || 'Order Details'}</span>
      </nav>

      <AccountNavigation activeTab="orders" />

      {isLoading ? (
        <div className="thz-account-card" role="status" aria-live="polite">
          <p>Loading order details...</p>
        </div>
      ) : errorState ? (
        <div className="thz-account-card" role="alert">
          <h1 className="thz-account-card-title">
            {errorState.isNotFound ? 'Order Not Found' : 'Unable to Load Order'}
          </h1>
          <p className="thz-account-card-desc">{errorState.message}</p>
          <div className="thz-account-card-actions">
            {!errorState.isNotFound ? (
              <button
                type="button"
                className="thz-btn-primary"
                onClick={() => setReloadKey((k) => k + 1)}
              >
                Retry
              </button>
            ) : null}
            <button type="button" className="thz-btn-secondary" onClick={navigateToOrders}>
              Back to Order History
            </button>
          </div>
        </div>
      ) : order ? (
        <>
          <div className="thz-account-header-card">
            <div className="thz-account-header-info">
              <span className="thz-account-kicker">ORDER DETAILS &amp; TRACKING</span>
              <h1 className="thz-account-title">Order {order.orderNumber}</h1>
              <p className="thz-account-subtitle">
                Placed on {formatDateTime(order.createdAt)} · {order.customerSegment} Order
              </p>
            </div>
            <div className="thz-account-header-actions">
              <span className={getOrderBadgeClass(order.orderStatus)}>
                {formatStatusLabel(order.orderStatus)}
              </span>
              <button
                type="button"
                className="thz-btn-secondary"
                onClick={() => setReloadKey((k) => k + 1)}
              >
                Refresh Status
              </button>
              <button type="button" className="thz-btn-secondary" onClick={navigateToOrders}>
                Back to Orders
              </button>
            </div>
          </div>

          <div className="thz-account-grid">
            {/* Order & Payment Summary */}
            <section className="thz-account-card" aria-labelledby="order-summary-heading">
              <h2 id="order-summary-heading" className="thz-account-card-title">
                Order &amp; Payment Summary
              </h2>
              <dl className="thz-account-detail-list">
                <div className="thz-account-detail-row">
                  <dt>Order Status</dt>
                  <dd>{formatStatusLabel(order.orderStatus)}</dd>
                </div>
                <div className="thz-account-detail-row">
                  <dt>Payment Status</dt>
                  <dd>{formatStatusLabel(order.paymentStatus)}</dd>
                </div>
                {order.paymentSummary?.paidAt ? (
                  <div className="thz-account-detail-row">
                    <dt>Paid On</dt>
                    <dd>{formatDateTime(order.paymentSummary.paidAt)}</dd>
                  </div>
                ) : null}
                <div className="thz-account-detail-row">
                  <dt>Material Subtotal</dt>
                  <dd>{formatPaiseToINR(order.materialSubtotalPaise)}</dd>
                </div>
                <div className="thz-account-detail-row">
                  <dt>Delivery Fee</dt>
                  <dd>{formatPaiseToINR(order.deliveryFeePaise)}</dd>
                </div>
                <div className="thz-account-detail-row">
                  <dt>Taxes (GST)</dt>
                  <dd>{formatPaiseToINR(order.taxTotalPaise)}</dd>
                </div>
                <div className="thz-account-detail-row">
                  <dt>Grand Total</dt>
                  <dd>
                    <strong>{formatPaiseToINR(order.grandTotalPaise)}</strong>
                  </dd>
                </div>
              </dl>
              {order.cancellationReason ? (
                <div className="thz-auth-alert thz-auth-alert-error" role="note">
                  <span>Cancellation Reason: {order.cancellationReason}</span>
                </div>
              ) : null}
            </section>

            {/* Delivery Site & Service Area */}
            <section className="thz-account-card" aria-labelledby="delivery-site-heading">
              <h2 id="delivery-site-heading" className="thz-account-card-title">
                Delivery Site Information
              </h2>
              <dl className="thz-account-detail-list">
                <div className="thz-account-detail-row">
                  <dt>Site Label</dt>
                  <dd>{order.deliveryAddress.label}</dd>
                </div>
                <div className="thz-account-detail-row">
                  <dt>Recipient</dt>
                  <dd>
                    {order.deliveryAddress.recipientName} ({order.deliveryAddress.phone})
                  </dd>
                </div>
                <div className="thz-account-detail-row">
                  <dt>Address</dt>
                  <dd>
                    {order.deliveryAddress.streetAddress}
                    {order.deliveryAddress.landmark ? `, ${order.deliveryAddress.landmark}` : ''},{' '}
                    {order.deliveryAddress.city}, {order.deliveryAddress.state} -{' '}
                    {order.deliveryAddress.pincode}
                  </dd>
                </div>
                <div className="thz-account-detail-row">
                  <dt>Service Area</dt>
                  <dd>
                    {order.serviceArea.name} ({order.serviceArea.city}, {order.serviceArea.state})
                  </dd>
                </div>
                {order.deliveryAddress.heavyVehicleAccessInstructions ? (
                  <div className="thz-account-detail-row">
                    <dt>Site Access Notes</dt>
                    <dd>{order.deliveryAddress.heavyVehicleAccessInstructions}</dd>
                  </div>
                ) : null}
              </dl>
            </section>
          </div>

          {/* Ordered Items */}
          <section className="thz-account-card" aria-labelledby="ordered-items-heading">
            <h2 id="ordered-items-heading" className="thz-account-card-title">
              Ordered Items ({order.items.length})
            </h2>
            <div className="thz-order-items-table-wrap">
              <table className="thz-order-items-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>SKU</th>
                    <th>Qty</th>
                    <th>Unit Price</th>
                    <th>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item) => (
                    <tr key={`${item.sku}-${item.unitCode}`}>
                      <td>
                        <strong>{item.title}</strong>
                        <div className="thz-order-item-brand">{item.brand}</div>
                      </td>
                      <td>{item.sku}</td>
                      <td>
                        {item.quantity} {item.unitCode}
                      </td>
                      <td>{formatPaiseToINR(item.unitPricePaise)}</td>
                      <td>{formatPaiseToINR(item.lineSubtotalPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Parent Order Status History */}
          <section className="thz-account-card" aria-labelledby="order-history-heading">
            <h2 id="order-history-heading" className="thz-account-card-title">
              Order Status Timeline
            </h2>
            {order.statusHistory.length === 0 ? (
              <p className="thz-account-card-desc">
                No status transitions have been recorded yet beyond initial order creation.
              </p>
            ) : (
              <ul className="thz-timeline-list">
                {order.statusHistory.map((entry, idx) => (
                  <li key={`${entry.status}-${entry.timestamp}-${idx}`} className="thz-timeline-item">
                    <strong>{formatStatusLabel(entry.status)}</strong>
                    <span className="thz-timeline-time">{formatDateTime(entry.timestamp)}</span>
                    {entry.reason ? <p className="thz-timeline-reason">{entry.reason}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Fulfilment Units & Tracking */}
          <section className="thz-account-card" aria-labelledby="fulfilment-units-heading">
            <h2 id="fulfilment-units-heading" className="thz-account-card-title">
              Fulfilment &amp; Shipment Tracking
            </h2>
            <p className="thz-account-card-desc">
              Live vehicle GPS, courier contact, and delivery OTP verification are not available in
              the current tracking model; recorded fulfilment unit statuses and timestamps are shown
              below.
            </p>

            {order.fulfilmentUnits.length === 0 ? (
              <div className="thz-auth-alert" role="status">
                <span>
                  Fulfilment units have not been assigned to this order yet.
                </span>
              </div>
            ) : (
              <div className="thz-fulfilment-list">
                {order.fulfilmentUnits.map((unit) => (
                  <article key={unit.fulfilmentUnitNumber} className="thz-fulfilment-card">
                    <div className="thz-order-card-header">
                      <div>
                        <span className="thz-order-number-label">Fulfilment Unit</span>
                        <h3 className="thz-fulfilment-number">{unit.fulfilmentUnitNumber}</h3>
                        <p className="thz-order-date">
                          Partner: <strong>{unit.partnerDisplayName}</strong> ·{' '}
                          {getDeliveryModeLabel(unit.deliveryMode)}
                        </p>
                      </div>
                      <span className={getFulfilmentBadgeClass(unit.fulfilmentStatus)}>
                        {formatStatusLabel(unit.fulfilmentStatus)}
                      </span>
                    </div>

                    <div className="thz-fulfilment-items">
                      {unit.items.map((item) => (
                        <div key={`${unit.fulfilmentUnitNumber}-${item.sku}`} className="thz-fulfilment-item-row">
                          <span>
                            {item.title} ({item.sku})
                          </span>
                          <span>
                            {item.quantity} {item.unitCode}
                          </span>
                        </div>
                      ))}
                    </div>

                    {unit.statusHistory.length > 0 ? (
                      <ul className="thz-timeline-list">
                        {unit.statusHistory.map((h, idx) => (
                          <li key={`${h.status}-${h.timestamp}-${idx}`} className="thz-timeline-item">
                            <strong>{formatStatusLabel(h.status)}</strong>
                            <span className="thz-timeline-time">{formatDateTime(h.timestamp)}</span>
                            {h.reason ? <p className="thz-timeline-reason">{h.reason}</p> : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="thz-order-date">No status updates recorded for this shipment yet.</p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
};
