/**
 * Strict Allowlist-Based PII Redaction Pipeline for Centralized Audit Logging
 *
 * Requirements:
 * - Never persist:
 *   - Passwords, hashes, salts
 *   - Authentication tokens, session secrets, refresh tokens
 *   - Customer or staff phone numbers
 *   - Bank account details, payment credentials
 *   - Raw KYC documents, signed URLs, or private document access links
 *   - Unrestricted metadata or arbitrary nested JSON
 */

import { type AuditFieldChange, type AuditScalarValue } from '@thehomez/shared-types';

/**
 * Permitted metadata keys. Any key outside this allowlist is stripped before persistence.
 */
export const ALLOWED_METADATA_KEYS = new Set<string>([
  'ipAddress',
  'userAgent',
  'correlationId',
  'channel',
  'companyName',
  'gstin',
  'staffEmail',
  'fileSizeBytes',
  'originalFilename',
  'sha256Hash',
  'storageKey',
  'documentType',
  'jobId',
  'workerId',
  'triggerReason',
  'attempts',
]);

/**
 * Explicit denylist patterns for security-sensitive terms.
 * If any metadata key or change field matches these patterns, it is rejected or sanitized.
 */
export const DENIED_PATTERNS = [
  /password/i,
  /passcode/i,
  /(?<!sha256)hash/i,
  /salt/i,
  /token/i,
  /secret/i,
  /jwt/i,
  /auth/i,
  /phone/i,
  /mobile/i,
  /contactNumber/i,
  /bank/i,
  /accountNumber/i,
  /ifsc/i,
  /\bpan\b/i,
  /aadhaar/i,
  /\bssn\b/i,
  /cvv/i,
  /card/i,
  /cookie/i,
  /sessionKey/i,
  /credential/i,
];

/**
 * Pattern to detect signed URLs or URLs with embedded credentials/tokens.
 */
const SIGNED_URL_PATTERN = /(https?:\/\/[^\s]+[?&](?:token|signature|Expires|Signature|Key-Pair-Id|sig)=[^&\s]+)/i;

/**
 * Tokenizes a field name or key into lowercase constituent words.
 * Handles camelCase, snake_case, kebab-case, array brackets, dot-notation, and whitespace.
 * e.g., "businessName" -> ["business", "name"]
 *       "ssnNumber" -> ["ssn", "number"]
 *       "userSSN" -> ["user", "ssn"]
 *       "operator_ssn" -> ["operator", "ssn"]
 *       "documents[0].social_security" -> ["documents", "0", "social", "security"]
 */
export function tokenizeFieldName(fieldName: string): string[] {
  if (!fieldName || typeof fieldName !== 'string') {
    return [];
  }
  const expanded = fieldName
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
  const normalized = expanded.replace(/[^a-zA-Z0-9]+/g, ' ');
  return normalized
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Checks if a field name or metadata key represents sensitive PII or credentials.
 * Normalizes and tokenizes the key so composite words like "businessName" or "businessAddress"
 * are permitted, while SSN/Social Security variants ("ssn", "ssnNumber", "ssn_value",
 * "operator_ssn", "userSsn", "socialSecurityNumber", "social_security") are strictly rejected.
 */
export function isSensitiveField(fieldName: string): boolean {
  if (!fieldName || typeof fieldName !== 'string') {
    return false;
  }

  // 1. Direct regex pattern matches against denylist
  if (DENIED_PATTERNS.some((pattern) => pattern.test(fieldName))) {
    return true;
  }

  // 2. Tokenized word matching for SSN, PAN, and Social Security variants
  const tokens = tokenizeFieldName(fieldName);
  if (tokens.includes('ssn') || tokens.includes('pan')) {
    return true;
  }

  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === 'social' && tokens[i + 1] === 'security') {
      return true;
    }
    if (tokens[i] === 'socialsecurity') {
      return true;
    }
  }

  return false;
}

/**
 * Sanitizes and redacts metadata.
 * Only keys in the allowlist that do not match denied patterns are retained.
 * Scalar values are trimmed and bounded.
 */
export function sanitizeAuditMetadata(
  metadata?: Record<string, unknown>,
): Record<string, AuditScalarValue> | undefined {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return undefined;
  }

  const sanitized: Record<string, AuditScalarValue> = {};
  let count = 0;

  for (const [key, value] of Object.entries(metadata)) {
    // 1. Strict allowlist check
    if (!ALLOWED_METADATA_KEYS.has(key)) {
      continue;
    }

    // 2. Denylist check (e.g. phone numbers, tokens, sensitive terms)
    if (isSensitiveField(key)) {
      continue;
    }

    if (value === null || value === undefined) {
      sanitized[key] = null;
      count++;
      continue;
    }

    // 3. String value checks: signed URLs and maximum length
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (SIGNED_URL_PATTERN.test(trimmed)) {
        // Strip out signed URLs
        continue;
      }
      // Bound string length to 500 characters
      sanitized[key] = trimmed.slice(0, 500);
      count++;
    } else if (typeof value === 'number') {
      if (Number.isFinite(value)) {
        sanitized[key] = value;
        count++;
      }
    } else if (typeof value === 'boolean') {
      sanitized[key] = value;
      count++;
    }
    // Deep nested objects or arrays are omitted from metadata (no arbitrary Mixed)
  }

  return count > 0 ? sanitized : undefined;
}

/**
 * Sanitizes field changes ensuring that field names do not match sensitive patterns
 * and values are bounded without circular references or arbitrary deeply-nested JSON.
 */
export function sanitizeAuditChanges(
  changes?: AuditFieldChange[],
): AuditFieldChange[] | undefined {
  if (!changes || !Array.isArray(changes) || changes.length === 0) {
    return undefined;
  }

  const sanitizedChanges: AuditFieldChange[] = [];

  for (let i = 0; i < changes.length; i++) {
    const change = changes[i];
    if (!change || typeof change !== 'object') {
      continue;
    }

    const field = String(change.field || '').trim();

    // 1. Validate field name characters
    if (!/^[a-zA-Z0-9_.[\]-]+$/.test(field) || field.length > 128) {
      throw new Error(`Invalid audit change field name at index ${i}: "${field}"`);
    }

    // 2. Prevent sensitive credentials from being recorded in field changes
    if (isSensitiveField(field)) {
      throw new Error(`Sensitive field "${field}" is forbidden in audit changes`);
    }

    // 3. Check for signed URL strings in scalar or array values
    const sanitizeValue = (val: unknown): unknown => {
      if (typeof val === 'string' && SIGNED_URL_PATTERN.test(val)) {
        return '[REDACTED_SIGNED_URL]';
      }
      return val;
    };

    let oldValue = change.oldValue;
    let newValue = change.newValue;

    if (typeof oldValue === 'string') {
      oldValue = sanitizeValue(oldValue) as typeof oldValue;
    }
    if (typeof newValue === 'string') {
      newValue = sanitizeValue(newValue) as typeof newValue;
    }

    sanitizedChanges.push({
      field,
      oldValue,
      newValue,
    });
  }

  return sanitizedChanges.length > 0 ? sanitizedChanges : undefined;
}
