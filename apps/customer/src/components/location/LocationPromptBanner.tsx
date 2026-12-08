import React, { useEffect, useState } from 'react';
import { FiMapPin, FiNavigation, FiX } from 'react-icons/fi';
import { useStorefront } from '../../context/StorefrontContext.js';
import {
  checkGeolocationPermissionState,
  detectCurrentPincode,
  recordLocationPromptDecision,
  shouldShowLocationPrompt,
} from '../../api/location-detection.js';

export const LocationPromptBanner: React.FC = () => {
  const {
    pincode,
    apiClient,
    setPincodeResult,
    openLocationModal,
  } = useStorefront();

  const [visible, setVisible] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (pincode) {
      setVisible(false);
      return;
    }

    let cancelled = false;

    const initLocationCheck = async () => {
      const permState = await checkGeolocationPermissionState();
      if (cancelled) return;

      if (permState === 'granted') {
        try {
          const detectedPin = await detectCurrentPincode();
          if (cancelled) return;
          const res = await apiClient.checkPincode(detectedPin);
          if (cancelled) return;
          if (res.serviceable && res.serviceArea) {
            setPincodeResult(res.pincode, true, res.serviceArea);
          } else {
            setPincodeResult(res.pincode, false);
          }
        } catch {
          // Silently fall back to manual PIN selection if auto-detection fails
        }
        return;
      }

      if (shouldShowLocationPrompt(Boolean(pincode), permState)) {
        setVisible(true);
      }
    };

    void initLocationCheck();
    return () => {
      cancelled = true;
    };
  }, [pincode, apiClient, setPincodeResult]);

  if (!visible || pincode) {
    return null;
  }

  const handleUseLocation = async () => {
    recordLocationPromptDecision('accepted');
    setDetecting(true);
    setErrorMsg(null);
    try {
      const detectedPin = await detectCurrentPincode();
      const res = await apiClient.checkPincode(detectedPin);
      if (res.serviceable && res.serviceArea) {
        setPincodeResult(res.pincode, true, res.serviceArea);
      } else {
        setPincodeResult(res.pincode, false);
      }
      setVisible(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to detect your PIN. Please enter it manually.',
      );
    } finally {
      setDetecting(false);
    }
  };

  const handleManualEntry = () => {
    recordLocationPromptDecision('dismissed');
    setVisible(false);
    openLocationModal();
  };

  const handleDecline = () => {
    recordLocationPromptDecision('declined');
    setVisible(false);
  };

  return (
    <div className="thz-location-prompt-banner" role="region" aria-label="Delivery location prompt">
      <div className="thz-location-prompt-inner">
        <div className="thz-location-prompt-copy">
          <FiMapPin size={18} aria-hidden="true" style={{ color: 'var(--thz-primary)', flexShrink: 0 }} />
          <div>
            <strong>Check delivery availability in your area</strong>
            <p>
              {errorMsg ??
                'Use your current location to auto-detect your 6-digit delivery PIN, or enter it manually.'}
            </p>
          </div>
        </div>
        <div className="thz-location-prompt-actions">
          <button
            type="button"
            className="thz-btn-primary thz-btn-compact"
            onClick={() => void handleUseLocation()}
            disabled={detecting}
          >
            <FiNavigation size={14} aria-hidden="true" />
            <span>{detecting ? 'Detecting…' : 'Use Current Location'}</span>
          </button>
          <button
            type="button"
            className="thz-btn-secondary thz-btn-compact"
            onClick={handleManualEntry}
            disabled={detecting}
          >
            Enter PIN Manually
          </button>
          <button
            type="button"
            className="thz-notice-dismiss"
            onClick={handleDecline}
            aria-label="Decline location prompt"
          >
            <FiX size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
