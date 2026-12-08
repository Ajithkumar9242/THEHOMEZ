/**
 * TheHomez Delivery PIN Selector & Service Area Eligibility Modal
 *
 * Implements:
 * - 6-digit Indian Postal PIN Code validation (/^[1-9][0-9]{5}$/)
 * - Serviceability lookup via GET /api/v1/service-areas/check
 * - Decision #50 / AC-DISCOV-25 Unserviceable View-Only Mode
 * - Strict exclusion of waitlist forms and customer data collection
 */

import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { FiAlertTriangle, FiCheckCircle, FiNavigation, FiX } from 'react-icons/fi';
import { useStorefront, type ServiceAreaSummary } from '../../context/StorefrontContext.js';
import { PINCODE_REGEX } from '@thehomez/shared-types';
import { detectCurrentPincode } from '../../api/location-detection.js';

export const LocationModal: React.FC = () => {
  const {
    pincode: currentPincode,
    isLocationModalOpen,
    closeLocationModal,
    setPincodeResult,
    clearPincode,
    apiClient,
  } = useStorefront();

  const [pinInput, setPinInput] = useState(currentPincode || '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [checkResult, setCheckResult] = useState<{
    checked: boolean;
    serviceable: boolean;
    pincode: string;
    serviceArea?: ServiceAreaSummary;
  } | null>(null);

  if (!isLocationModalOpen) {
    return null;
  }

  const runPincodeCheck = async (targetPin: string) => {
    if (!PINCODE_REGEX.test(targetPin)) {
      setErrorMsg('Please enter a valid 6-digit Indian postal PIN code (e.g. 560037)');
      setCheckResult(null);
      return;
    }

    setErrorMsg(null);
    setLoading(true);

    try {
      const response = await apiClient.checkPincode(targetPin);
      setCheckResult({
        checked: true,
        serviceable: response.serviceable,
        pincode: response.pincode,
        serviceArea: response.serviceArea,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to check delivery location availability',
      );
      setCheckResult(null);
    } finally {
      setLoading(false);
    }
  };

  const handleCheck = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await runPincodeCheck(pinInput.trim());
  };

  const handleDetectLocation = async () => {
    setErrorMsg(null);
    setDetectingLocation(true);
    try {
      const detectedPin = await detectCurrentPincode();
      setPinInput(detectedPin);
      await runPincodeCheck(detectedPin);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to detect your current location. Please enter PIN manually.',
      );
    } finally {
      setDetectingLocation(false);
    }
  };

  const handleConfirmServiceable = () => {
    if (checkResult && checkResult.serviceable && checkResult.serviceArea) {
      setPincodeResult(checkResult.pincode, true, checkResult.serviceArea);
      closeLocationModal();
    }
  };

  const handleConfirmUnserviceable = () => {
    if (checkResult && !checkResult.serviceable) {
      setPincodeResult(checkResult.pincode, false);
      closeLocationModal();
    }
  };

  const handleClearLocation = () => {
    clearPincode();
    setPinInput('');
    setCheckResult(null);
    closeLocationModal();
  };

  return (
    <motion.div
      className="thz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-modal-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeLocationModal();
      }}
    >
      <motion.div
        className="thz-modal-box"
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="thz-modal-header">
          <h2 id="location-modal-title" className="thz-modal-title">
            Select Delivery Location
          </h2>
          <button
            type="button"
            className="thz-close-btn"
            onClick={closeLocationModal}
            aria-label="Close location selector"
          >
            <FiX size={20} aria-hidden="true" />
          </button>
        </div>

        <p style={{ fontSize: '0.9rem', color: 'var(--thz-text-secondary)', marginBottom: '12px' }}>
          Enter your site PIN code or detect your current location to view local inventory, lead
          times, and regional pricing.
        </p>

        <button
          type="button"
          className="thz-btn-secondary"
          style={{ width: '100%', marginBottom: '14px', gap: '8px' }}
          onClick={() => void handleDetectLocation()}
          disabled={detectingLocation || loading}
        >
          <FiNavigation size={15} aria-hidden="true" />
          <span>{detectingLocation ? 'Detecting your PIN…' : 'Use My Current Location'}</span>
        </button>

        {/* PIN Entry Form */}
        <form onSubmit={handleCheck} style={{ marginBottom: '16px' }}>
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              type="text"
              maxLength={6}
              className="thz-search-input"
              style={{
                borderRadius: '6px',
                textAlign: 'center',
                fontSize: '1.1rem',
                letterSpacing: '0.1em',
                paddingLeft: '12px',
              }}
              placeholder="e.g. 560037"
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                setCheckResult(null);
                setErrorMsg(null);
              }}
              aria-label="6-digit postal PIN code"
              autoFocus
            />
            <button
              type="submit"
              className="thz-btn-primary"
              disabled={loading || pinInput.length !== 6}
              style={{ minWidth: '110px' }}
            >
              {loading ? 'Checking...' : 'Check'}
            </button>
          </div>
        </form>

        {/* Validation Error */}
        {errorMsg && (
          <div className="thz-notice-banner warning" role="alert" style={{ marginBottom: '16px' }}>
            <FiAlertTriangle size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Serviceable State */}
        {checkResult && checkResult.serviceable && checkResult.serviceArea && (
          <div style={{ marginBottom: '16px' }}>
            <div
              className="thz-notice-banner"
              style={{
                backgroundColor: 'var(--thz-success-bg)',
                borderColor: 'var(--thz-success-border)',
                color: 'var(--thz-success-text)',
              }}
            >
              <FiCheckCircle size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
              <div>
                <strong>Delivery Available</strong>
                <p style={{ fontSize: '0.85rem', marginTop: '2px' }}>
                  Covered by {checkResult.serviceArea.name} ({checkResult.serviceArea.city},{' '}
                  {checkResult.serviceArea.state})
                </p>
              </div>
            </div>
            <button
              type="button"
              className="thz-btn-primary"
              style={{ width: '100%' }}
              onClick={handleConfirmServiceable}
            >
              Set Location to {checkResult.pincode}
            </button>
          </div>
        )}

        {/* Unserviceable State (Decision #50 / AC-DISCOV-25) */}
        {checkResult && !checkResult.serviceable && (
          <div style={{ marginBottom: '16px' }}>
            <div className="thz-notice-banner warning" role="status">
              <FiAlertTriangle size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
              <div>
                <strong>Delivery not available in this area</strong>
                <p style={{ fontSize: '0.85rem', marginTop: '4px' }}>
                  We do not deliver to postal code {checkResult.pincode} yet. You can still browse
                  materials in view-only mode.
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                type="button"
                className="thz-btn-primary"
                onClick={handleConfirmUnserviceable}
              >
                Browse Catalogue in View-Only Mode
              </button>
              <button
                type="button"
                className="thz-btn-secondary"
                onClick={() => {
                  setPinInput('');
                  setCheckResult(null);
                }}
              >
                Enter Another PIN
              </button>
            </div>
          </div>
        )}

        {/* Clear Location Action */}
        <div
          style={{
            borderTop: '1px solid var(--thz-border-subtle)',
            paddingTop: '12px',
            textAlign: 'center',
          }}
        >
          <button
            type="button"
            className="thz-btn-secondary"
            style={{ width: '100%', fontSize: '0.85rem' }}
            onClick={handleClearLocation}
          >
            Clear Location (Browse Unlocalized)
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};
