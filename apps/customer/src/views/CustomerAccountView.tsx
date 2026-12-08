/**
 * TheHomez Customer Account & Profile Management View (`/account`)
 *
 * Protected customer-only route guarded by `<ProtectedRoute>`.
 * Displays customer-safe profile details, supports editing supported fields
 * (name, email) via `PATCH /api/v1/customer/profile`, active delivery location
 * context, saved address book navigation, and session revocation controls.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  updateCustomerProfileSchema,
  type ICustomerProfileDto,
} from '@thehomez/shared-types';
import { ProfileApiError, ProfileClient } from '../api/profile-client.js';
import { useAuth } from '../context/AuthContext.js';
import { useStorefront } from '../context/StorefrontContext.js';
import { AccountNavigation } from '../components/addresses/AccountNavigation.js';

function formatTimestamp(value?: Date | string | null): string {
  if (!value) {
    return 'Current session';
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return date.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export const CustomerAccountView: React.FC = () => {
  const {
    user,
    authorizedFetch,
    isLoading,
    authError,
    refreshProfile,
    logout,
    logoutAll,
    clearError,
  } = useAuth();
  const {
    pincode,
    serviceArea,
    isServiceable,
    customerSegment,
    openLocationModal,
    navigateToHome,
    navigateToPlp,
    navigateToAddresses,
    navigateToOrders,
  } = useStorefront();

  const profileClient = useMemo(
    () => new ProfileClient({ fetchWithAuth: authorizedFetch }),
    [authorizedFetch],
  );

  const [syncedProfile, setSyncedProfile] = useState<ICustomerProfileDto | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isRefreshingProfile, setIsRefreshingProfile] = useState<boolean>(false);

  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [nameInput, setNameInput] = useState<string>('');
  const [emailInput, setEmailInput] = useState<string>('');
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; email?: string }>({});
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Reset local synced profile if the authenticated user changes
  useEffect(() => {
    setSyncedProfile(null);
    setIsEditing(false);
    setFieldErrors({});
  }, [user?.id]);

  const displayedName = syncedProfile ? syncedProfile.name : (user?.name ?? null);
  const displayedPhone = syncedProfile?.phone ?? user?.phone ?? '—';
  const displayedEmail = syncedProfile ? syncedProfile.email : (user?.email ?? null);
  const displayedStatus = syncedProfile?.status ?? user?.status ?? 'ACTIVE';
  const displayedSegment =
    syncedProfile?.customerSegment ?? customerSegment;
  const displayedLastLogin = syncedProfile
    ? syncedProfile.lastLoginAt
    : (user?.lastLoginAt ?? null);
  const displayedCreatedAt = syncedProfile
    ? syncedProfile.createdAt
    : (user?.createdAt ?? null);

  const handleRefreshProfile = async () => {
    setActionMessage(null);
    setActionError(null);
    clearError();
    setIsRefreshingProfile(true);
    try {
      const freshProfile = await profileClient.getProfile();
      setSyncedProfile(freshProfile);
      await refreshProfile().catch(() => undefined);
      setActionMessage('Account profile synced with server.');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to refresh account profile right now.',
      );
    } finally {
      setIsRefreshingProfile(false);
    }
  };

  const handleStartEdit = () => {
    setActionMessage(null);
    setActionError(null);
    clearError();
    setFieldErrors({});
    setNameInput(displayedName ?? '');
    setEmailInput(displayedEmail ?? '');
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    if (isSaving) return;
    setIsEditing(false);
    setFieldErrors({});
    setActionError(null);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    setActionMessage(null);
    setActionError(null);
    setFieldErrors({});

    const candidatePayload = {
      name: nameInput.trim() === '' ? null : nameInput.trim(),
      email: emailInput.trim() === '' ? null : emailInput.trim().toLowerCase(),
    };

    const parsed = updateCustomerProfileSchema.safeParse(candidatePayload);
    if (!parsed.success) {
      const nextFieldErrors: { name?: string; email?: string } = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'name' && !nextFieldErrors.name) {
          nextFieldErrors.name = issue.message;
        } else if (field === 'email' && !nextFieldErrors.email) {
          nextFieldErrors.email = issue.message;
        }
      }
      setFieldErrors(nextFieldErrors);
      if (!nextFieldErrors.name && !nextFieldErrors.email) {
        setActionError(parsed.error.issues[0]?.message ?? 'Please check your profile details.');
      }
      return;
    }

    setIsSaving(true);
    try {
      const updated = await profileClient.updateProfile(parsed.data);
      setSyncedProfile(updated);
      setIsEditing(false);
      await refreshProfile().catch(() => undefined);
      setActionMessage('Your profile has been updated.');
    } catch (err) {
      if (err instanceof ProfileApiError) {
        if (err.code === 'EMAIL_ALREADY_IN_USE') {
          setFieldErrors({ email: err.message });
        } else if (err.details && err.details.length > 0) {
          const nextErrors: { name?: string; email?: string } = {};
          for (const detail of err.details) {
            if (detail.field === 'name' && !nextErrors.name) {
              nextErrors.name = detail.message;
            } else if (detail.field === 'email' && !nextErrors.email) {
              nextErrors.email = detail.message;
            }
          }
          if (nextErrors.name || nextErrors.email) {
            setFieldErrors(nextErrors);
          } else {
            setActionError(err.message);
          }
        } else {
          setActionError(err.message);
        }
      } else {
        setActionError(
          err instanceof Error ? err.message : 'Unable to save profile changes right now.',
        );
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogout = async () => {
    setActionMessage(null);
    setActionError(null);
    await logout();
  };

  const handleLogoutAll = async () => {
    setActionMessage(null);
    setActionError(null);
    try {
      await logoutAll();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to sign out of all devices right now. Please try again.',
      );
    }
  };

  const displayedError = actionError ?? authError?.message ?? null;

  return (
    <section className="thz-account-section" aria-labelledby="thz-account-heading">
      <nav className="thz-breadcrumb-nav" aria-label="Breadcrumb">
        <button type="button" className="thz-breadcrumb-btn" onClick={navigateToHome}>
          Home
        </button>
        <span aria-hidden="true">/</span>
        <span style={{ color: 'var(--thz-text-primary)', fontWeight: 600 }}>My Account</span>
      </nav>

      <AccountNavigation activeTab="overview" />

      <div className="thz-account-header">
        <div>
          <span className="thz-account-eyebrow">Verified Customer Session</span>
          <h1 id="thz-account-heading" className="thz-account-title">
            Customer Account
          </h1>
          <p className="thz-account-subtitle">
            Manage your profile details, saved delivery addresses, and site localization.
          </p>
        </div>

        <div className="thz-account-header-actions">
          <button
            type="button"
            className="thz-btn-secondary"
            onClick={() => navigateToPlp({})}
          >
            Browse Catalogue
          </button>
          <button
            type="button"
            className="thz-btn-primary"
            onClick={() => {
              void handleLogout();
            }}
            disabled={isLoading}
          >
            {isLoading ? 'Signing out…' : 'Sign Out'}
          </button>
        </div>
      </div>

      {displayedError ? (
        <div className="thz-notice-banner error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <div style={{ flex: 1 }}>
            <strong>Account Notice</strong>
            <p style={{ fontSize: '0.875rem', marginTop: '2px' }}>{displayedError}</p>
          </div>
          <div className="thz-cart-error-actions">
            {actionError && !isEditing ? (
              <button
                type="button"
                className="thz-btn-secondary thz-btn-compact"
                onClick={() => {
                  void handleRefreshProfile();
                }}
                disabled={isRefreshingProfile}
              >
                Retry
              </button>
            ) : null}
            <button
              type="button"
              className="thz-btn-secondary"
              onClick={() => {
                setActionError(null);
                clearError();
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {actionMessage ? (
        <div className="thz-notice-banner success" role="status" aria-live="polite">
          <span aria-hidden="true">✓</span>
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: '0.875rem', fontWeight: 500 }}>{actionMessage}</p>
          </div>
        </div>
      ) : null}

      <div className="thz-account-grid">
        <div className="thz-account-card">
          <div className="thz-account-card-header">
            <h2 className="thz-account-card-title">Customer Profile</h2>
            <span className="thz-account-status-pill">{displayedStatus}</span>
          </div>

          {isEditing ? (
            <form
              className="thz-profile-form"
              onSubmit={(e) => {
                void handleSaveProfile(e);
              }}
              noValidate
            >
              <div className="thz-profile-field">
                <label htmlFor="thz-profile-name">Full Name</label>
                <input
                  id="thz-profile-name"
                  type="text"
                  maxLength={80}
                  placeholder="Enter your full name"
                  value={nameInput}
                  onChange={(e) => {
                    setNameInput(e.target.value);
                    if (fieldErrors.name) {
                      setFieldErrors((prev) => ({ ...prev, name: undefined }));
                    }
                  }}
                  disabled={isSaving}
                  aria-invalid={Boolean(fieldErrors.name)}
                />
                {fieldErrors.name ? (
                  <p className="thz-field-error" role="alert">
                    {fieldErrors.name}
                  </p>
                ) : null}
              </div>

              <div className="thz-profile-field">
                <label htmlFor="thz-profile-email">Email Address</label>
                <input
                  id="thz-profile-email"
                  type="email"
                  maxLength={254}
                  placeholder="name@example.com"
                  value={emailInput}
                  onChange={(e) => {
                    setEmailInput(e.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  disabled={isSaving}
                  aria-invalid={Boolean(fieldErrors.email)}
                />
                {fieldErrors.email ? (
                  <p className="thz-field-error" role="alert">
                    {fieldErrors.email}
                  </p>
                ) : null}
              </div>

              <div className="thz-profile-readonly">
                <span>Registered Mobile Number (Verified, Read-Only)</span>
                <strong className="thz-mono">{displayedPhone}</strong>
              </div>

              <div className="thz-account-card-actions">
                <button type="submit" className="thz-btn-primary" disabled={isSaving}>
                  {isSaving ? 'Saving…' : 'Save Changes'}
                </button>
                <button
                  type="button"
                  className="thz-btn-secondary"
                  onClick={handleCancelEdit}
                  disabled={isSaving}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <>
              <dl className="thz-account-dl">
                <div className="thz-account-dl-row">
                  <dt>Full Name</dt>
                  <dd>{displayedName ?? 'Not set'}</dd>
                </div>
                <div className="thz-account-dl-row">
                  <dt>Mobile Number</dt>
                  <dd className="thz-mono">{displayedPhone}</dd>
                </div>
                <div className="thz-account-dl-row">
                  <dt>Email Address</dt>
                  <dd>{displayedEmail ?? 'Not set'}</dd>
                </div>
                <div className="thz-account-dl-row">
                  <dt>Pricing Segment</dt>
                  <dd>
                    {displayedSegment === 'B2B' ? 'Verified B2B Contractor' : 'Retail (B2C)'}
                  </dd>
                </div>
                <div className="thz-account-dl-row">
                  <dt>Last Sign-In</dt>
                  <dd>{formatTimestamp(displayedLastLogin)}</dd>
                </div>
                <div className="thz-account-dl-row">
                  <dt>Member Since</dt>
                  <dd>{formatTimestamp(displayedCreatedAt)}</dd>
                </div>
              </dl>

              <div className="thz-account-card-actions">
                <button
                  type="button"
                  className="thz-btn-primary"
                  onClick={handleStartEdit}
                  disabled={isRefreshingProfile || isLoading}
                >
                  Edit Profile
                </button>
                <button
                  type="button"
                  className="thz-btn-secondary"
                  onClick={() => {
                    void handleRefreshProfile();
                  }}
                  disabled={isRefreshingProfile || isLoading}
                >
                  {isRefreshingProfile ? 'Syncing…' : 'Refresh Profile'}
                </button>
                <button
                  type="button"
                  className="thz-btn-secondary thz-btn-danger-outline"
                  onClick={() => {
                    void handleLogoutAll();
                  }}
                  disabled={isLoading}
                >
                  Sign Out All Devices
                </button>
              </div>
            </>
          )}
        </div>

        <div className="thz-account-card">
          <div className="thz-account-card-header">
            <h2 className="thz-account-card-title">Delivery Localization</h2>
            <span className="thz-account-segment-pill">
              {isServiceable === true
                ? 'Serviceable'
                : isServiceable === false
                  ? 'Unserviceable'
                  : 'Not Set'}
            </span>
          </div>

          <dl className="thz-account-dl">
            <div className="thz-account-dl-row">
              <dt>Active PIN Code</dt>
              <dd className="thz-mono">{pincode ?? 'Not selected'}</dd>
            </div>
            <div className="thz-account-dl-row">
              <dt>Dispatch Hub</dt>
              <dd>
                {isServiceable === true && serviceArea
                  ? `${serviceArea.name} (${serviceArea.code})`
                  : isServiceable === false
                    ? 'Outside active delivery zone (view-only mode)'
                    : 'Select a PIN to check live hub availability'}
              </dd>
            </div>
          </dl>

          <div className="thz-account-card-actions">
            <button type="button" className="thz-btn-secondary" onClick={openLocationModal}>
              {pincode ? 'Change Delivery PIN' : 'Select Delivery PIN'}
            </button>
          </div>
        </div>

        <div className="thz-account-card">
          <div className="thz-account-card-header">
            <h2 className="thz-account-card-title">Delivery Site Addresses</h2>
            <span className="thz-account-segment-pill">Address Book</span>
          </div>

          <p className="thz-account-card-copy">
            Save construction site and delivery addresses, assign on-site receiver contacts, add
            heavy-vehicle access notes, and verify PIN serviceability.
          </p>

          <div className="thz-account-card-actions">
            <button type="button" className="thz-btn-primary" onClick={navigateToAddresses}>
              Manage Saved Addresses
            </button>
          </div>
        </div>

        <div className="thz-account-card">
          <div className="thz-account-card-header">
            <h2 className="thz-account-card-title">Order History &amp; Tracking</h2>
            <span className="thz-account-segment-pill">Orders</span>
          </div>

          <p className="thz-account-card-copy">
            Review placed material orders, inspect multi-partner fulfilment units, and track
            recorded delivery status updates.
          </p>

          <div className="thz-account-card-actions">
            <button type="button" className="thz-btn-primary" onClick={navigateToOrders}>
              View Order History
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
