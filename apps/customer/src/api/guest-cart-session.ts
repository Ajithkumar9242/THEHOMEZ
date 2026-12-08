/**
 * Guest Cart Session Token Persistence Utility
 *
 * Manages the anonymous `X-Cart-Session-Token` (UUID v4) for guest shopping carts
 * using the Customer App's `localStorage` convention with an in-memory fallback
 * for restricted/private-browsing environments.
 *
 * Security Invariants:
 * - Only stores an opaque anonymous UUID v4 cart token (never JWTs or PII).
 * - Validates stored tokens against `@thehomez/shared-types` `guestCartTokenHeaderSchema`.
 */

import { guestCartTokenHeaderSchema } from '@thehomez/shared-types';

export const GUEST_CART_TOKEN_STORAGE_KEY = 'thehomez.customer.cartSessionToken';

let inMemoryFallbackToken: string | null = null;

function formatUuidV4FromBytes(bytes: Uint8Array): string {
  // Set RFC 4122 version (4) and variant (10xx) bits
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function generateGuestCartToken(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    const candidate = globalThis.crypto.randomUUID();
    if (isValidGuestCartToken(candidate)) {
      return candidate;
    }
  }

  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return formatUuidV4FromBytes(bytes);
}

export function isValidGuestCartToken(token: unknown): token is string {
  return typeof token === 'string' && guestCartTokenHeaderSchema.safeParse(token).success;
}

function readRawToken(): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(GUEST_CART_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Private browsing or blocked storage: fall back to in-memory token
  }
  return inMemoryFallbackToken;
}

function writeRawToken(token: string): void {
  inMemoryFallbackToken = token;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(GUEST_CART_TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // Keep in-memory fallback when localStorage is unavailable
  }
}

export function clearStoredGuestCartToken(): void {
  inMemoryFallbackToken = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(GUEST_CART_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage removal errors
  }
}

/**
 * Returns the persisted guest cart token if present and valid; otherwise null.
 * Does NOT generate a new token so brand-new visitors avoid eager `/cart` calls.
 */
export function getStoredGuestCartToken(): string | null {
  const raw = readRawToken();
  if (!raw) {
    return null;
  }
  if (!isValidGuestCartToken(raw)) {
    clearStoredGuestCartToken();
    return null;
  }
  return raw;
}

/**
 * Returns the persisted valid guest cart token or generates and persists a new UUID v4 token.
 */
export function getOrCreateGuestCartToken(): string {
  const existing = getStoredGuestCartToken();
  if (existing) {
    return existing;
  }
  const fresh = generateGuestCartToken();
  writeRawToken(fresh);
  return fresh;
}

/**
 * Replaces any existing guest cart token with a freshly generated UUID v4 token.
 * Used to recover gracefully if the server rejects an expired/invalid guest token.
 */
export function rotateGuestCartToken(): string {
  const fresh = generateGuestCartToken();
  writeRawToken(fresh);
  return fresh;
}
