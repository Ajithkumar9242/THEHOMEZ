/**
 * Geolocation Permission & Indian Postal PIN Detection Utility
 *
 * Enforces:
 * - Checks browser geolocation permission state before requesting coordinates
 * - Auto-resolves PIN only when browser permission is already 'granted'
 * - Never sends precise coordinates to TheHomez backend (reverse-geocodes to 6-digit PIN first)
 * - Application prompt limit: at most 2 prompts, persisted in localStorage
 * - Respects browser-level permission denial
 */

import { PINCODE_REGEX } from '@thehomez/shared-types';

export const LOCATION_PROMPT_COUNT_KEY = 'thehomez_location_prompt_count';
export const LOCATION_PROMPT_DECISION_KEY = 'thehomez_location_prompt_decision';
export const MAX_LOCATION_PROMPTS = 2;

export type LocationPromptDecision = 'accepted' | 'declined' | 'dismissed' | null;
export type GeolocationPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported';

export interface LocationPromptState {
  count: number;
  decision: LocationPromptDecision;
}

export function getLocationPromptState(): LocationPromptState {
  if (typeof window === 'undefined') {
    return { count: 0, decision: null };
  }
  try {
    const rawCount = window.localStorage?.getItem(LOCATION_PROMPT_COUNT_KEY);
    const parsedCount = rawCount ? Number.parseInt(rawCount, 10) : 0;
    const count = Number.isFinite(parsedCount) && parsedCount >= 0 ? parsedCount : 0;
    const rawDecision = window.localStorage?.getItem(LOCATION_PROMPT_DECISION_KEY);
    const decision: LocationPromptDecision =
      rawDecision === 'accepted' || rawDecision === 'declined' || rawDecision === 'dismissed'
        ? rawDecision
        : null;
    return { count, decision };
  } catch {
    return { count: 0, decision: null };
  }
}

export function recordLocationPromptDecision(
  decision: Exclude<LocationPromptDecision, null>,
): LocationPromptState {
  const current = getLocationPromptState();
  const nextCount = current.count + 1;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOCATION_PROMPT_COUNT_KEY, String(nextCount));
      window.localStorage.setItem(LOCATION_PROMPT_DECISION_KEY, decision);
    }
  } catch {
    // Ignore storage access errors
  }
  return { count: nextCount, decision };
}

export function shouldShowLocationPrompt(
  hasPincode: boolean,
  permissionState: GeolocationPermissionState,
): boolean {
  if (hasPincode) return false;
  if (permissionState === 'denied' || permissionState === 'unsupported') return false;
  const { count, decision } = getLocationPromptState();
  if (decision === 'declined') return false;
  return count < MAX_LOCATION_PROMPTS;
}

export async function checkGeolocationPermissionState(): Promise<GeolocationPermissionState> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return 'unsupported';
  }
  try {
    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      const status = await navigator.permissions.query({ name: 'geolocation' });
      if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
        return status.state;
      }
    }
  } catch {
    // Fallback to 'prompt' when Permissions API is unavailable
  }
  return 'prompt';
}

export function extractIndianPincode(rawPostcode: unknown): string | null {
  if (typeof rawPostcode !== 'string') return null;
  const digits = rawPostcode.replace(/\D/g, '');
  if (digits.length >= 6) {
    const candidate = digits.slice(0, 6);
    if (PINCODE_REGEX.test(candidate)) {
      return candidate;
    }
  }
  return null;
}

export async function reverseGeocodeToPincode(lat: number, lon: number): Promise<string> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
    String(lat),
  )}&lon=${encodeURIComponent(String(lon))}&addressdetails=1`;

  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error('Unable to resolve postal PIN from your location. Please enter PIN manually.');
  }
  const payload = (await response.json()) as { address?: { postcode?: string } } | null;
  const pin = extractIndianPincode(payload?.address?.postcode);
  if (!pin) {
    throw new Error('Could not determine a valid 6-digit Indian PIN code for your location.');
  }
  return pin;
}

export function getBrowserCoordinates(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not supported by this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
      },
      (err) => {
        if (err.code === 1) {
          reject(new Error('Location access was denied. Please enter your 6-digit PIN manually.'));
        } else {
          reject(new Error('Unable to detect your current location. Please enter your PIN manually.'));
        }
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    );
  });
}

export async function detectCurrentPincode(): Promise<string> {
  const coords = await getBrowserCoordinates();
  return reverseGeocodeToPincode(coords.latitude, coords.longitude);
}
