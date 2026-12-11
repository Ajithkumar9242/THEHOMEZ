import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  E164_PHONE_REGEX,
  type ICartValidationResultDto,
  type ICheckoutSessionDto,
  type ICreateCustomerAddressDto,
  type ICustomerAddressDto,
  type IUpdateCustomerAddressDto,
} from '@thehomez/shared-types';
import {
  FiAlertCircle,
  FiArrowLeft,
  FiCheck,
  FiCheckCircle,
  FiMapPin,
  FiPackage,
  FiPlus,
  FiRefreshCw,
  FiShield,
  FiShoppingBag,
  FiUser,
} from 'react-icons/fi';
import { AddressApiError, AddressClient } from '../api/address-client.js';
import { CartApiError, CartClient } from '../api/cart-client.js';
import { CheckoutApiError, CheckoutClient } from '../api/checkout-client.js';
import { ProfileClient } from '../api/profile-client.js';
import { clearStoredGuestCartToken, getStoredGuestCartToken } from '../api/guest-cart-session.js';
import {
  AddressFormModal,
  mapServerValidationErrors,
  normalizeAddressPhone,
  type AddressFormErrors,
} from '../components/addresses/index.js';
import { useAuth } from '../context/AuthContext.js';
import { useOptionalCart } from '../context/CartContext.js';
import { useStorefront } from '../context/StorefrontContext.js';

const money = (paise: number | null) =>
  paise == null
    ? '—'
    : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);

const RETRY_KEY_STORAGE = 'thehomez.checkout.prepare-retry';
type StoredRetry = { fingerprint: string; key: string };

export const CheckoutPreparationView: React.FC = () => {
  const { authorizedFetch, user } = useAuth();
  const storefront = useStorefront();
  const { navigateToCart, navigateToAddresses, navigateToUrl } = storefront;
  const cartCtx = useOptionalCart();

  const addresses = useMemo(() => new AddressClient({ fetchWithAuth: authorizedFetch }), [authorizedFetch]);
  const cartApi = useMemo(() => new CartClient({ fetchWithAuth: authorizedFetch }), [authorizedFetch]);
  const checkout = useMemo(() => new CheckoutClient({ fetchWithAuth: authorizedFetch }), [authorizedFetch]);
  const profileApi = useMemo(() => new ProfileClient({ fetchWithAuth: authorizedFetch }), [authorizedFetch]);

  const [savedAddresses, setSavedAddresses] = useState<ICustomerAddressDto[]>([]);
  const [localCart, setLocalCart] = useState<ICartValidationResultDto['cart'] | null>(null);
  const [accountPhone, setAccountPhone] = useState<string>(() => user?.phone ?? '');
  const [useDifferentRecipientPhone, setUseDifferentRecipientPhone] = useState(false);
  const [recipientPhoneOverride, setRecipientPhoneOverride] = useState('');
  const [recipientPhoneError, setRecipientPhoneError] = useState<string | null>(null);
  const [selectedAddress, setSelectedAddress] = useState('');
  const [validation, setValidation] = useState<ICartValidationResultDto | null>(null);
  const [session, setSession] = useState<ICheckoutSessionDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Inline AddressFormModal state so customers can add an address without leaving checkout
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [isSavingAddress, setIsSavingAddress] = useState(false);
  const [addressFormError, setAddressFormError] = useState<string | null>(null);
  const [addressFieldErrors, setAddressFieldErrors] = useState<AddressFormErrors>({});

  const inFlight = useRef(false);
  const keyRef = useRef<StoredRetry | null>(null);
  const cartCtxRef = useRef(cartCtx);
  cartCtxRef.current = cartCtx;

  const cart = cartCtx?.cart ?? localCart;

  const normalizedOverridePhone = useMemo(() => {
    if (!useDifferentRecipientPhone) return null;
    const trimmed = recipientPhoneOverride.trim();
    if (!trimmed) return '';
    return normalizeAddressPhone(trimmed);
  }, [useDifferentRecipientPhone, recipientPhoneOverride]);

  const effectiveRecipientPhone = useDifferentRecipientPhone
    ? (normalizedOverridePhone ?? '')
    : accountPhone;

  const setSyncedCart = useCallback((nextCart: ICartValidationResultDto['cart'] | null) => {
    setLocalCart(nextCart);
    if (cartCtxRef.current?.loadCart && nextCart) {
      void cartCtxRef.current.loadCart().catch(() => undefined);
    }
  }, []);

  const ensureGuestCartMigrated = useCallback(async () => {
    const ctx = cartCtxRef.current;
    const storedToken = ctx?.pendingMigrationToken ?? getStoredGuestCartToken();
    if (!storedToken) return;

    if (ctx?.retryGuestCartMigration) {
      await ctx.retryGuestCartMigration();
      return;
    }

    try {
      const migrated = await cartApi.migrateGuestCart(storedToken);
      clearStoredGuestCartToken();
      setLocalCart(migrated.cart);
    } catch (err) {
      if (err instanceof CartApiError && (err.status === 400 || err.status === 404 || err.status === 410)) {
        clearStoredGuestCartToken();
      } else {
        throw err;
      }
    }
  }, [cartApi]);

  const refreshCartAndAddresses = useCallback(async () => {
    await ensureGuestCartMigrated();
    const ctx = cartCtxRef.current;
    const [freshCart, freshAddresses] = await Promise.all([
      ctx?.loadCart ? ctx.loadCart().then(() => null).catch(() => cartApi.getCart()) : cartApi.getCart(),
      addresses.listAddresses(),
    ]);
    if (freshCart) {
      setLocalCart(freshCart);
    }
    setSavedAddresses(freshAddresses);
    setSelectedAddress((current) =>
      current && freshAddresses.some((a) => a.id === current)
        ? current
        : (freshAddresses.find((a) => a.isDefault) ?? freshAddresses[0])?.id ?? '',
    );
  }, [addresses, cartApi, ensureGuestCartMigrated]);

  const initializeCheckout = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const sessionId = new URLSearchParams(window.location.search).get('session');
      await ensureGuestCartMigrated();
      const ctx = cartCtxRef.current;
      const [freshCart, freshAddresses, restoredSession, profile] = await Promise.all([
        ctx?.loadCart ? ctx.loadCart().then(() => null).catch(() => cartApi.getCart()) : cartApi.getCart(),
        addresses.listAddresses(signal),
        sessionId ? checkout.getSession(sessionId).catch(() => null) : Promise.resolve(null),
        profileApi.getProfile(signal).catch(() => null),
      ]);
      if (signal?.aborted) return;
      if (profile?.phone) {
        setAccountPhone(profile.phone);
      } else if (user?.phone) {
        setAccountPhone(user.phone);
      }
      if (freshCart) {
        setLocalCart(freshCart);
      }
      setSavedAddresses(freshAddresses);
      const preferred =
        restoredSession?.deliveryAddressSnapshot.addressId ??
        (freshAddresses.find((a) => a.isDefault) ?? freshAddresses[0])?.id ??
        '';
      setSelectedAddress(preferred);
      setSession(restoredSession);
      if (restoredSession) {
        setNotice(
          restoredSession.status === 'PREPARED'
            ? 'Active checkout snapshot restored.'
            : `Previous checkout snapshot (${restoredSession.status.toLowerCase()}) is no longer active.`,
        );
      }
    } catch (err) {
      if (!signal?.aborted) {
        setError(messageFor(err));
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [addresses, cartApi, checkout, ensureGuestCartMigrated]);

  useEffect(() => {
    const controller = new AbortController();
    void initializeCheckout(controller.signal);
    return () => controller.abort();
  }, [initializeCheckout]);

  useEffect(() => {
    const expiresAt = session ? new Date(session.expiresAt).getTime() : 0;
    const remaining = expiresAt - Date.now();
    if (!session || session.status !== 'PREPARED' || remaining <= 0) return;
    setNowMs(Date.now());
    const timer = window.setTimeout(() => setNowMs(Date.now()), remaining + 50);
    return () => window.clearTimeout(timer);
  }, [session]);

  const selected = savedAddresses.find((a) => a.id === selectedAddress);

  const validateForAddress = async () => {
    if (!selected) throw new Error('Select a saved delivery address first.');
    const result = await cartApi.validateCart({
      addressId: selected.id,
      ...(cart ? { expectedVersion: cart.version } : {}),
    });
    setSyncedCart(result.cart);
    setValidation(result);
    setSession(null);
    return result;
  };

  const handleValidate = async () => {
    if (busy || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await validateForAddress();
      setNotice(
        result.isServiceable
          ? 'Delivery serviceability checked for this address.'
          : 'This cart is not currently serviceable to the selected address.',
      );
    } catch (err) {
      setError(messageFor(err));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const handleAcknowledge = async () => {
    if (busy || inFlight.current || !validation?.validationSnapshotId || !selected) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await cartApi.acknowledgePrices({
        expectedVersion: validation.cart.version,
        validationSnapshotId: validation.validationSnapshotId,
      });
      setValidation(null);
      await refreshCartAndAddresses();
      setNotice('Updated material prices acknowledged. Validate again to create a fresh checkout snapshot.');
    } catch (err) {
      setError(messageFor(err));
      if (err instanceof CartApiError && err.status === 409) {
        await refreshCartAndAddresses().catch(() => undefined);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const handlePrepare = async () => {
    if (busy || inFlight.current || !selected) return;
    if (useDifferentRecipientPhone) {
      const normalized = normalizedOverridePhone ?? '';
      if (!normalized || !E164_PHONE_REGEX.test(normalized)) {
        setRecipientPhoneError('Enter a valid 10-digit Indian mobile or E.164 phone number (e.g. +919876543210).');
        return;
      }
      setRecipientPhoneError(null);
    }
    if (session && !activeSession) {
      keyRef.current = null;
      try {
        sessionStorage.removeItem(RETRY_KEY_STORAGE);
      } catch {
        /* Storage is optional. */
      }
    }
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const ready =
        validation?.validationSnapshotId && validation.evaluatedPincode === selected.pincode
          ? validation
          : await validateForAddress();
      if (!ready.isValidForCheckout || !ready.validationSnapshotId) {
        setNotice(
          ready.priceChangedItems.length
            ? 'Review and explicitly acknowledge the updated prices below, then validate again.'
            : 'Resolve the cart validation issues below before preparing checkout.',
        );
        return;
      }
      const body = {
        addressId: selected.id,
        expectedCartVersion: ready.cart.version,
        validationSnapshotId: ready.validationSnapshotId,
      };
      // Backend request identity binds the saved address and cart version; the fresh
      // validation snapshot is proof for this attempt but does not change its payload.
      const fingerprint = JSON.stringify({
        addressId: body.addressId,
        expectedCartVersion: body.expectedCartVersion,
      });
      if (!keyRef.current || keyRef.current.fingerprint !== fingerprint) {
        let stored: StoredRetry | null = null;
        try {
          stored = JSON.parse(sessionStorage.getItem(RETRY_KEY_STORAGE) ?? 'null') as StoredRetry | null;
        } catch {
          stored = null;
        }
        const key = stored?.fingerprint === fingerprint ? stored.key : checkout.createIdempotencyKey();
        keyRef.current = { fingerprint, key };
        try {
          sessionStorage.setItem(RETRY_KEY_STORAGE, JSON.stringify({ fingerprint, key } satisfies StoredRetry));
        } catch {
          /* Private browsing may disable session storage; in-memory retry remains available. */
        }
      }
      const response = await checkout.prepare(body, keyRef.current!.key);
      setSession(response.session);
      setNotice(
        response.idempotentReplay
          ? 'Active checkout snapshot restored.'
          : 'Checkout readiness verified. Order placement and payment are not yet available.',
      );
      navigateToUrl(`/checkout/prepare?session=${encodeURIComponent(response.session.sessionId)}`, {
        replace: true,
      });
    } catch (err) {
      if (err instanceof CheckoutApiError && err.code === 'PRICE_DRIFT_UNACKNOWLEDGED') {
        setNotice(
          'Prices changed. Review the updated details below and explicitly acknowledge them before continuing.',
        );
        try {
          await validateForAddress();
        } catch (validationErr) {
          setError(messageFor(validationErr));
        }
      } else if (err instanceof CheckoutApiError && err.status === 409) {
        keyRef.current = null;
        try {
          sessionStorage.removeItem(RETRY_KEY_STORAGE);
        } catch {
          /* Storage is optional. */
        }
        setError(
          err.code === 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'
            ? 'This retry key is no longer valid for the current request. Validate the cart again to start a new preparation attempt.'
            : 'The cart changed while preparing checkout. Reload the cart and validate again.',
        );
        await refreshCartAndAddresses().catch(() => undefined);
      } else if (err instanceof CheckoutApiError && err.status === 410) {
        keyRef.current = null;
        setSession(null);
        setError('The checkout snapshot expired. Validate the cart and prepare a new one.');
        try {
          sessionStorage.removeItem(RETRY_KEY_STORAGE);
        } catch {
          /* Storage is optional. */
        }
      } else {
        setError(messageFor(err));
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const handleCreateAddress = async (
    payload: ICreateCustomerAddressDto | IUpdateCustomerAddressDto,
  ) => {
    if (isSavingAddress) return;
    setIsSavingAddress(true);
    setAddressFormError(null);
    setAddressFieldErrors({});
    try {
      const created = await addresses.createAddress(payload as ICreateCustomerAddressDto);
      setSavedAddresses((prev) => {
        const normalizedPrev = created.isDefault
          ? prev.map((item) => ({ ...item, isDefault: false }))
          : prev;
        return created.isDefault ? [created, ...normalizedPrev] : [...normalizedPrev, created];
      });
      setSelectedAddress(created.id);
      setValidation(null);
      setSession(null);
      keyRef.current = null;
      setAddressModalOpen(false);
      setNotice(`Delivery address "${created.label}" added and selected.`);
    } catch (err) {
      if (err instanceof AddressApiError) {
        setAddressFormError(err.message);
        if (err.details) {
          setAddressFieldErrors(mapServerValidationErrors(err.details));
        }
      } else {
        setAddressFormError(
          err instanceof Error ? err.message : 'Unable to save address. Please try again.',
        );
      }
    } finally {
      setIsSavingAddress(false);
    }
  };

  const handleBrowseMaterials = () => {
    if (typeof storefront.navigateToPlp === 'function') {
      storefront.navigateToPlp({});
    } else {
      navigateToUrl('/products');
    }
  };

  const activeSession = session?.status === 'PREPARED' && new Date(session.expiresAt).getTime() > nowMs;
  const driftRows = validation?.priceChangedItems ?? [];
  const displayItems = session?.items ?? cart?.items ?? [];
  const subtotalPaise = activeSession
    ? session!.materialSubtotalPaise
    : (validation?.cart.materialSubtotalPaise ?? cart?.materialSubtotalPaise ?? 0);

  if (loading) {
    return (
      <section className="thz-checkout-page" role="status" aria-live="polite">
        <div className="thz-checkout-loading-card">
          <FiRefreshCw className="thz-spin-icon" size={20} aria-hidden="true" />
          <span>Loading checkout preparation…</span>
        </div>
      </section>
    );
  }

  return (
    <section className="thz-checkout-page" aria-labelledby="thz-checkout-title">
      <nav className="thz-breadcrumbs" aria-label="Breadcrumb">
        <button type="button" className="thz-breadcrumb-btn" onClick={navigateToCart}>
          Shopping Cart
        </button>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Checkout Preparation</span>
      </nav>

      {/* Progress Stepper: Cart -> Address -> Review */}
      <ol className="thz-checkout-stepper" aria-label="Checkout steps">
        <li className="thz-checkout-step completed">
          <span className="thz-checkout-step-dot" aria-hidden="true">
            <FiCheck size={13} />
          </span>
          <span className="thz-checkout-step-label">Cart</span>
        </li>
        <li className={`thz-checkout-step ${selected ? 'completed' : 'active'}`}>
          <span className="thz-checkout-step-dot" aria-hidden="true">
            {selected ? <FiCheck size={13} /> : '2'}
          </span>
          <span className="thz-checkout-step-label">Address</span>
        </li>
        <li className={`thz-checkout-step ${activeSession ? 'completed' : selected ? 'active' : ''}`}>
          <span className="thz-checkout-step-dot" aria-hidden="true">
            {activeSession ? <FiCheck size={13} /> : '3'}
          </span>
          <span className="thz-checkout-step-label">Review</span>
        </li>
      </ol>

      <header className="thz-checkout-header">
        <div>
          <h1 id="thz-checkout-title">Checkout Preparation</h1>
          <p>Review your identity, delivery destination and validated materials.</p>
        </div>
        <button type="button" className="thz-btn-secondary thz-checkout-back-btn" onClick={navigateToCart}>
          <FiArrowLeft size={15} aria-hidden="true" />
          <span>Back to Cart</span>
        </button>
      </header>

      {error && (
        <div className="thz-account-error-banner thz-checkout-alert-row" role="alert">
          <div className="thz-checkout-alert-content">
            <FiAlertCircle size={18} aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            className="thz-btn-secondary"
            onClick={() => void initializeCheckout()}
            disabled={busy}
          >
            Retry
          </button>
        </div>
      )}

      {notice && (
        <div className="thz-account-notice success thz-checkout-alert-content" role="status" aria-live="polite">
          <FiCheckCircle size={17} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {cartCtx?.pendingMigrationToken && cartCtx?.error && (
        <div className="thz-account-error-banner thz-checkout-alert-row" role="alert">
          <div className="thz-checkout-alert-content">
            <FiAlertCircle size={18} aria-hidden="true" />
            <span>{cartCtx.error}</span>
          </div>
          <button
            type="button"
            className="thz-btn-secondary"
            onClick={() => void refreshCartAndAddresses()}
            disabled={busy}
          >
            Retry Cart Merge
          </button>
        </div>
      )}

      <div className="thz-checkout-grid">
        <div className="thz-checkout-main">
          {/* Customer Profile & Recipient Phone Card */}
          <section className="thz-checkout-card" aria-labelledby="thz-checkout-customer">
            <div className="thz-checkout-card-head">
              <h2 id="thz-checkout-customer">
                <FiUser size={17} aria-hidden="true" />
                <span>Customer</span>
              </h2>
              <span className="thz-checkout-verified-pill">Verified OTP</span>
            </div>
            <div className="thz-checkout-customer-row">
              <strong>Signed-in customer</strong>
              <span>{accountPhone || 'Phone unavailable'}</span>
            </div>

            {accountPhone ? (
              <div className="thz-checkout-recipient-phone">
                <div className="thz-checkout-recipient-head">
                  <span>
                    Delivery recipient phone:{' '}
                    <strong>{effectiveRecipientPhone || accountPhone}</strong>
                  </span>
                  <button
                    type="button"
                    className="thz-breadcrumb-btn"
                    onClick={() => {
                      setUseDifferentRecipientPhone((prev) => {
                        const next = !prev;
                        if (!next) {
                          setRecipientPhoneOverride('');
                          setRecipientPhoneError(null);
                        }
                        return next;
                      });
                    }}
                  >
                    {useDifferentRecipientPhone ? 'Use account phone' : 'Use a different recipient phone'}
                  </button>
                </div>

                {useDifferentRecipientPhone && (
                  <div className="thz-checkout-override-box">
                    <label htmlFor="thz-checkout-recipient-override" className="thz-form-label">
                      Alternate recipient phone
                    </label>
                    <input
                      id="thz-checkout-recipient-override"
                      type="tel"
                      inputMode="tel"
                      className={`thz-form-input thz-mono${recipientPhoneError ? ' error' : ''}`}
                      placeholder="+919876543210 or 9876543210"
                      value={recipientPhoneOverride}
                      onChange={(e) => {
                        setRecipientPhoneOverride(e.target.value);
                        if (recipientPhoneError) setRecipientPhoneError(null);
                      }}
                      aria-invalid={recipientPhoneError ? 'true' : undefined}
                    />
                    {recipientPhoneError ? (
                      <p className="thz-form-error" role="alert">
                        {recipientPhoneError}
                      </p>
                    ) : (
                      <p className="thz-form-helper">
                        E.164 (+919876543210) or 10-digit Indian mobile. Pre-fills new delivery addresses.
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="thz-checkout-empty-box" style={{ marginTop: '12px' }}>
                <p>No account phone number is available on your profile.</p>
                <div className="thz-checkout-empty-actions">
                  <button
                    type="button"
                    className="thz-btn-secondary"
                    onClick={() => {
                      if (typeof storefront.navigateToAccount === 'function') {
                        storefront.navigateToAccount();
                      } else {
                        navigateToUrl('/account');
                      }
                    }}
                  >
                    Open My Profile
                  </button>
                  <button
                    type="button"
                    className="thz-btn-primary"
                    onClick={() => setUseDifferentRecipientPhone(true)}
                  >
                    Enter Delivery Phone
                  </button>
                </div>
                {useDifferentRecipientPhone && (
                  <div className="thz-checkout-override-box">
                    <label htmlFor="thz-checkout-recipient-override" className="thz-form-label">
                      Delivery recipient phone
                    </label>
                    <input
                      id="thz-checkout-recipient-override"
                      type="tel"
                      inputMode="tel"
                      className={`thz-form-input thz-mono${recipientPhoneError ? ' error' : ''}`}
                      placeholder="+919876543210 or 9876543210"
                      value={recipientPhoneOverride}
                      onChange={(e) => {
                        setRecipientPhoneOverride(e.target.value);
                        if (recipientPhoneError) setRecipientPhoneError(null);
                      }}
                    />
                    {recipientPhoneError ? (
                      <p className="thz-form-error" role="alert">
                        {recipientPhoneError}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Delivery Address Selection Card */}
          <section className="thz-checkout-card" aria-labelledby="thz-checkout-address">
            <div className="thz-checkout-card-head">
              <h2 id="thz-checkout-address">
                <FiMapPin size={17} aria-hidden="true" />
                <span>Delivery address</span>
              </h2>
              <div className="thz-checkout-card-actions">
                <button
                  type="button"
                  className="thz-btn-secondary thz-checkout-add-address-btn"
                  onClick={() => {
                    setAddressFormError(null);
                    setAddressFieldErrors({});
                    setAddressModalOpen(true);
                  }}
                >
                  <FiPlus size={15} aria-hidden="true" />
                  <span>Add Delivery Address</span>
                </button>
              </div>
            </div>

            {savedAddresses.length === 0 ? (
              <div className="thz-checkout-empty-box">
                <FiMapPin size={22} aria-hidden="true" />
                <div>
                  <p>No saved delivery addresses are available.</p>
                  <p className="thz-checkout-muted-copy">
                    Add your jobsite or home delivery address to validate serviceability and pricing.
                  </p>
                </div>
                <div className="thz-checkout-empty-actions">
                  <button
                    type="button"
                    className="thz-btn-primary"
                    onClick={() => {
                      setAddressFormError(null);
                      setAddressFieldErrors({});
                      setAddressModalOpen(true);
                    }}
                  >
                    <FiPlus size={15} aria-hidden="true" />
                    <span>Add Delivery Address</span>
                  </button>
                  <button type="button" className="thz-btn-secondary" onClick={navigateToAddresses}>
                    Manage Addresses
                  </button>
                </div>
              </div>
            ) : (
              <fieldset className="thz-checkout-address-list">
                <legend className="thz-visually-hidden">Choose a delivery address</legend>
                {savedAddresses.map((address) => (
                  <label className="thz-checkout-address-option" key={address.id}>
                    <input
                      type="radio"
                      name="checkout-address"
                      value={address.id}
                      checked={selectedAddress === address.id}
                      onChange={() => {
                        setSelectedAddress(address.id);
                        setValidation(null);
                        setSession(null);
                        keyRef.current = null;
                      }}
                    />
                    <span>
                      <strong>
                        {address.label} · {address.recipientName}
                        {address.isDefault ? <em className="thz-checkout-default-tag">Default</em> : null}
                      </strong>
                      <span>
                        {address.streetAddress}
                        {address.landmark ? `, ${address.landmark}` : ''}
                      </span>
                      <span>
                        {address.city}, {address.state} {address.pincode}
                      </span>
                      <span>{address.phone}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
            )}

            {validation && (
              <p
                className={`thz-checkout-serviceability ${validation.isServiceable ? 'is-ok' : 'is-warn'}`}
                role="status"
              >
                {validation.isServiceable
                  ? `Serviceable to ${validation.evaluatedPincode}.`
                  : `Not serviceable to ${validation.evaluatedPincode ?? selected?.pincode ?? 'this address'}.`}
              </p>
            )}
          </section>

          {/* Validated Cart Items Card */}
          <section className="thz-checkout-card" aria-labelledby="thz-checkout-items">
            <div className="thz-checkout-card-head">
              <h2 id="thz-checkout-items">
                <FiShoppingBag size={17} aria-hidden="true" />
                <span>Validated cart</span>
              </h2>
              {displayItems.length > 0 && (
                <span className="thz-checkout-item-count">
                  {displayItems.length} {displayItems.length === 1 ? 'item' : 'items'}
                </span>
              )}
            </div>

            {!displayItems.length ? (
              <div className="thz-checkout-empty-box">
                <FiPackage size={22} aria-hidden="true" />
                <div>
                  <p>Your cart is empty.</p>
                  <p className="thz-checkout-muted-copy">
                    Add structural materials from the catalog to prepare a checkout snapshot.
                  </p>
                </div>
                <div className="thz-checkout-empty-actions">
                  <button type="button" className="thz-btn-primary" onClick={handleBrowseMaterials}>
                    Browse Materials
                  </button>
                  <button type="button" className="thz-btn-secondary" onClick={navigateToCart}>
                    Return to cart
                  </button>
                </div>
              </div>
            ) : (
              <div className="thz-checkout-items-list">
                {displayItems.map((item) => {
                  const imageUrl = 'imageUrl' in item ? item.imageUrl : null;
                  const variantTitle = 'variantTitle' in item ? item.variantTitle : null;
                  return (
                    <div className="thz-checkout-line" key={item.productId + (item.variantId ?? '')}>
                      <div className="thz-checkout-line-media" aria-hidden="true">
                        {imageUrl ? (
                          <img src={imageUrl} alt="" loading="lazy" />
                        ) : (
                          <FiPackage size={20} />
                        )}
                      </div>
                      <div className="thz-checkout-line-info">
                        <strong>{item.title}</strong>
                        {variantTitle ? (
                          <span className="thz-checkout-line-variant">{variantTitle}</span>
                        ) : null}
                        <span>
                          {item.quantity} {item.unitCode} × {money(item.unitPricePaise)}
                        </span>
                      </div>
                      <strong className="thz-checkout-line-price">{money(item.lineSubtotalPaise)}</strong>
                    </div>
                  );
                })}
              </div>
            )}

            {driftRows.length > 0 && (
              <div className="thz-checkout-drift" role="alert">
                <h3>Material prices have changed</h3>
                <p>
                  Review these server supplied updates. Acknowledging applies only to the reviewed
                  validation and delivery address.
                </p>
                {driftRows.map((row, index) => (
                  <p key={`${row.itemId ?? index}-${index}`}>
                    {row.message}
                    {row.acknowledgedUnitPricePaise != null && row.currentUnitPricePaise != null
                      ? ` Previous ${money(row.acknowledgedUnitPricePaise)} · Updated ${money(row.currentUnitPricePaise)}`
                      : ''}
                  </p>
                ))}
                <button
                  type="button"
                  className="thz-btn-primary"
                  disabled={busy || !validation?.validationSnapshotId}
                  onClick={() => void handleAcknowledge()}
                >
                  Acknowledge reviewed prices
                </button>
              </div>
            )}
          </section>
        </div>

        {/* Sticky Preparation Summary Sidebar */}
        <aside className="thz-checkout-card thz-checkout-summary" aria-label="Checkout summary">
          <h2>Preparation summary</h2>
          <div className="thz-checkout-total">
            <span>Material subtotal</span>
            <strong>{money(subtotalPaise)}</strong>
          </div>
          <div className="thz-checkout-summary-notes">
            <p>Material prices are GST-exclusive net pricing.</p>
            <p>Delivery charges are pending final logistics rules.</p>
            <p>GST and other taxes are deferred and are not calculated here.</p>
          </div>

          {activeSession && (
            <div className="thz-checkout-session" role="status">
              <strong>Checkout snapshot: Prepared</strong>
              <span>Expires {new Date(session!.expiresAt).toLocaleString()}</span>
              {session!.cartModifiedSincePrepare && (
                <span>Your cart has changed since this snapshot.</span>
              )}
            </div>
          )}
          {session && !activeSession && (
            <p role="status">
              This checkout session is {session.status.toLowerCase()} and cannot be used as an active
              snapshot.
            </p>
          )}

          <button
            type="button"
            className="thz-btn-secondary"
            disabled={busy || !selected}
            onClick={() => void handleValidate()}
          >
            {busy ? 'Working…' : 'Validate or refresh readiness'}
          </button>
          <button
            type="button"
            className="thz-btn-primary"
            disabled={busy || !selected || !displayItems.length || driftRows.length > 0}
            onClick={() => void handlePrepare()}
          >
            {activeSession ? 'Refresh Checkout Snapshot' : 'Prepare Checkout Snapshot'}
          </button>
          <button type="button" className="thz-btn-secondary" onClick={navigateToCart}>
            Return to Cart
          </button>
          <p className="thz-checkout-boundary">
            <FiShield size={14} aria-hidden="true" />
            <span>Checkout readiness verified. Order placement and payment are not yet available.</span>
          </p>
        </aside>
      </div>

      <AddressFormModal
        isOpen={addressModalOpen}
        mode="create"
        initialAddress={null}
        defaultPhone={effectiveRecipientPhone || null}
        isFirstAddress={savedAddresses.length === 0}
        isSaving={isSavingAddress}
        serverError={addressFormError}
        serverFieldErrors={addressFieldErrors}
        onClearServerError={() => {
          setAddressFormError(null);
          setAddressFieldErrors({});
        }}
        onSubmit={handleCreateAddress}
        onClose={() => {
          if (!isSavingAddress) {
            setAddressModalOpen(false);
          }
        }}
      />
    </section>
  );
};

function messageFor(error: unknown): string {
  if (error instanceof CheckoutApiError || error instanceof CartApiError || error instanceof Error) {
    return error.message;
  }
  return 'Unable to load checkout preparation. Please try again.';
}
