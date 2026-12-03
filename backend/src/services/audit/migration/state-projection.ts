import { type AuditFieldChange, type AuditScalarValue } from '@thehomez/shared-types';
import { isSensitiveField } from '../audit-redaction.js';

/**
 * Per-action allowlists for historical Mixed previousState / newState projection.
 * Only fields listed here are eligible for canonical AuditFieldChange extraction.
 */
const ACTION_STATE_FIELD_ALLOWLIST: Record<string, readonly string[]> = {
  // Partner Audit Actions
  PARTNER_STATUS_CHANGED: ['status', 'isActive', 'suspensionReasonCode'],
  PARTNER_SERVICE_AREAS_ASSIGNED: ['serviceAreaIds'],
  PARTNER_AVAILABILITY_OVERRIDE: ['isAvailable', 'availabilityOverride', 'overrideActive'],
  PARTNER_PROFILE_UPDATED: ['businessName', 'legalName', 'deliveryMode', 'city', 'state'],
  PARTNER_OPERATOR_CREDENTIALS_UPDATED: ['status', 'roles', 'email'],
  PARTNER_REACTIVATED: ['status', 'reactivationReasonCode'],
  PARTNER_REACTIVATION_WAIVER_GRANTED: ['waiverGranted', 'waiverType'],
  PARTNER_DOCUMENT_UPLOADED: ['documentId', 'documentType', 'fileSizeBytes', 'originalFilename', 'sha256Hash'],
  PARTNER_DOCUMENT_STATUS_CHANGED: ['documentId', 'documentType', 'status', 'rejectionReason'],
  PARTNER_DOCUMENT_DELETED: ['documentId', 'documentType', 'isDeleted'],
  PARTNER_DOCUMENT_ACCESSED: ['documentId', 'documentType', 'ttlSeconds'],
  PARTNER_DOCUMENT_MANUAL_SECURITY_OVERRIDE_GRANTED: ['documentId', 'documentType', 'status', 'scanStatus'],
  PARTNER_DOCUMENT_SCAN_RESULT_RECORDED: ['documentId', 'documentType', 'scanStatus', 'scanGeneration'],
  PARTNER_DOCUMENT_RETROACTIVE_INFECTION_DETECTED: ['documentId', 'documentType', 'scanStatus', 'status'],
  STORAGE_CLEANUP_JOB_RETRY_TRIGGERED: ['status', 'attempts'],

  // Customer Audit Actions
  CUSTOMER_STATUS_CHANGED: ['status', 'isBlocked'],
  CUSTOMER_B2B_VERIFIED: ['b2bVerified', 'isB2BVerified', 'status', 'gstin'],
  CUSTOMER_B2B_REVOKED: ['b2bVerified', 'isB2BVerified', 'status'],

  // Order Audit Actions
  ORDER_CANCELLED: ['orderStatus', 'paymentStatus', 'affectedFulfilmentUnitsCount'],
  PARTNER_REASSIGNED: ['partnerId', 'assignedPartnerId', 'fulfilmentUnitId'],
  FULFILMENT_STATUS_UPDATED: ['fulfilmentStatus', 'status'],
  ORDER_STATUS_UPDATED: ['orderStatus', 'status'],
  PAYMENT_STATUS_UPDATED: ['paymentStatus', 'status'],
};

const SIGNED_URL_REGEX = /(https?:\/\/[^\s]+[?&](?:token|signature|Expires|Signature|Key-Pair-Id|sig)=[^&\s]+)/i;

function toBoundedScalarOrArray(val: unknown): { ok: true; value: AuditScalarValue | AuditScalarValue[] } | { ok: false } {
  if (val === null || val === undefined) {
    return { ok: true, value: null };
  }
  if (typeof val === 'string') {
    if (SIGNED_URL_REGEX.test(val) || val.length > 1024) {
      return { ok: false };
    }
    return { ok: true, value: val };
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? { ok: true, value: val } : { ok: false };
  }
  if (typeof val === 'boolean') {
    return { ok: true, value: val };
  }
  if (val instanceof Date) {
    return !isNaN(val.getTime()) ? { ok: true, value: val.toISOString() } : { ok: false };
  }
  // ObjectId-like
  if (typeof val === 'object' && val !== null && typeof (val as any).toHexString === 'function') {
    return { ok: true, value: (val as any).toHexString() };
  }
  if (Array.isArray(val)) {
    if (val.length > 50) return { ok: false };
    const scalars: AuditScalarValue[] = [];
    for (const item of val) {
      if (item === null || item === undefined) {
        scalars.push(null);
      } else if (typeof item === 'string') {
        if (SIGNED_URL_REGEX.test(item) || item.length > 1024) return { ok: false };
        scalars.push(item);
      } else if (typeof item === 'number') {
        if (!Number.isFinite(item)) return { ok: false };
        scalars.push(item);
      } else if (typeof item === 'boolean') {
        scalars.push(item);
      } else if (typeof item === 'object' && typeof (item as any).toHexString === 'function') {
        scalars.push((item as any).toHexString());
      } else {
        return { ok: false };
      }
    }
    return { ok: true, value: scalars };
  }
  return { ok: false };
}

export type StateProjectionResult =
  | { ok: true; changes: AuditFieldChange[] }
  | { ok: false; reason: string; offendingFields: string[] };

/**
 * Projects bounded, allowlisted AuditFieldChange[] from historical Mixed state objects.
 * Rejects/quarantines when non-allowlisted sensitive/nested fields are the only state present
 * or when allowlisted fields carry unsupported/oversized/signed-URL values.
 */
export function projectAllowlistedStateChanges(
  action: string,
  previousState: unknown,
  newState: unknown,
  options?: { allowEmptyChanges?: boolean },
): StateProjectionResult {
  const allowlist = ACTION_STATE_FIELD_ALLOWLIST[action];
  if (!allowlist) {
    return { ok: false, reason: `No state allowlist defined for action ${action}`, offendingFields: [] };
  }

  const prevObj =
    previousState && typeof previousState === 'object' && !Array.isArray(previousState)
      ? (previousState as Record<string, unknown>)
      : {};
  const nextObj =
    newState && typeof newState === 'object' && !Array.isArray(newState)
      ? (newState as Record<string, unknown>)
      : {};

  const allKeys = new Set([...Object.keys(prevObj), ...Object.keys(nextObj)]);
  const offendingFields: string[] = [];
  const changes: AuditFieldChange[] = [];

  for (const field of allowlist) {
    const hasPrev = Object.prototype.hasOwnProperty.call(prevObj, field);
    const hasNext = Object.prototype.hasOwnProperty.call(nextObj, field);
    if (!hasPrev && !hasNext) continue;

    if (isSensitiveField(field)) {
      offendingFields.push(field);
      continue;
    }

    const oldConverted = toBoundedScalarOrArray(prevObj[field]);
    const newConverted = toBoundedScalarOrArray(nextObj[field]);
    if (!oldConverted.ok || !newConverted.ok) {
      offendingFields.push(field);
      continue;
    }

    changes.push({
      field,
      oldValue: oldConverted.value,
      newValue: newConverted.value,
    });
  }

  if (offendingFields.length > 0) {
    return {
      ok: false,
      reason: 'Allowlisted state field contains unsupported nested object, oversized value, or signed URL',
      offendingFields,
    };
  }

  // If the legacy record had state keys, none were allowlisted, and empty changes are not permitted,
  // omission would compromise event meaning -> quarantine.
  if (changes.length === 0 && allKeys.size > 0 && !options?.allowEmptyChanges) {
    const unmappedKeys = [...allKeys].filter((k) => !allowlist.includes(k));
    return {
      ok: false,
      reason: 'Legacy state contains only unmapped or sensitive fields; omitting them compromises event meaning',
      offendingFields: unmappedKeys.slice(0, 10),
    };
  }

  return { ok: true, changes };
}
