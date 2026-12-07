import type { AuditProvenanceSourceCollection } from '@thehomez/shared-types';
import type { IAuditLogDocument } from '../../../models/audit-log.model.js';
import type { RecordAuditEventInput } from '../audit-log.service.js';
import { sanitizeAuditMetadata, sanitizeAuditChanges } from '../audit-redaction.js';

export type ProvenanceComparisonOutcome = 'EQUAL' | 'DIFFERENT' | 'UNKNOWN';
export type ProvenanceComparisonDiagnostic =
  | 'COMPLETE_EQUIVALENCE'
  | 'PARTIAL_EQUIVALENCE'
  | 'COMPARABLE_FIELD_MISMATCH'
  | 'UNCOMPARABLE_EVENT';

export interface ProvenanceComparisonResult {
  outcome: ProvenanceComparisonOutcome;
  diagnostic: ProvenanceComparisonDiagnostic;
  diffFields: string[];
  unknownFields: string[];
}

function stableStringify(val: unknown): string {
  if (val === undefined) return 'undefined';
  if (val === null || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map(stableStringify).join(',')}]`;
  const entries = Object.entries(val as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

const EMAIL_SOURCES = new Set<AuditProvenanceSourceCollection>([
  'partner_audit_logs', 'customer_audit_logs', 'order_audit_logs',
]);
const STAFF_ACTOR_SOURCES = new Set<AuditProvenanceSourceCollection>([
  'partner_audit_logs', 'customer_audit_logs', 'partner_applications.auditHistory',
]);
const METADATA_FIELDS: Partial<Record<AuditProvenanceSourceCollection, readonly string[]>> = {
  partner_audit_logs: ['staffEmail', 'ipAddress', 'userAgent', 'correlationId'],
  customer_audit_logs: ['staffEmail', 'ipAddress', 'userAgent', 'correlationId'],
  order_audit_logs: ['ipAddress', 'userAgent'],
};
const REASON_SOURCES = new Set<AuditProvenanceSourceCollection>([
  'partner_audit_logs', 'customer_audit_logs', 'order_audit_logs', 'price_history',
  'partner_applications.auditHistory',
]);

function normalizeEmail(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().toLowerCase() : null;
}

/**
 * Compare canonical content only where the named historical source preserves the field.
 * Missing source data is unknown, never equality with canonical null. Changes are a partial
 * projection: source-asserted fields are compared and canonical-only fields are unknown.
 */
export function verifyCanonicalEquivalence(
  existing: Pick<IAuditLogDocument, 'action' | 'timestamp' | 'actor' | 'target' | 'changes' | 'metadata' | 'reason' | 'source'>,
  expected: RecordAuditEventInput,
): ProvenanceComparisonResult {
  const diffFields: string[] = [];
  const unknownFields: string[] = [];
  const sourceCollection = expected.source?.collection as AuditProvenanceSourceCollection | undefined;
  const sourceId = expected.source?.id;
  const markUnknown = (field: string) => { if (!unknownFields.includes(field)) unknownFields.push(field); };

  if (existing.action !== expected.action) diffFields.push('action');
  const existingMs = existing.timestamp instanceof Date ? existing.timestamp.getTime() : NaN;
  const expectedMs = expected.timestamp instanceof Date ? expected.timestamp.getTime() : NaN;
  if (!Number.isFinite(existingMs) || !Number.isFinite(expectedMs)) markUnknown('timestamp');
  else if (existingMs !== expectedMs) diffFields.push('timestamp');

  if ((existing.actor?.id ?? null) !== (expected.actor.id ?? null)) diffFields.push('actor.id');
  if (sourceCollection && (STAFF_ACTOR_SOURCES.has(sourceCollection) || sourceCollection === 'order_audit_logs')) {
    if (existing.actor?.type !== expected.actor.type) diffFields.push('actor.type');
  } else markUnknown('actor.type');

  if (sourceCollection === 'order_audit_logs' && expected.actor.role) {
    if ((existing.actor?.role ?? null) !== expected.actor.role) diffFields.push('actor.role');
  } else markUnknown('actor.role');

  if (sourceCollection && EMAIL_SOURCES.has(sourceCollection) && normalizeEmail(expected.actor.email)) {
    if (normalizeEmail(existing.actor?.email) !== normalizeEmail(expected.actor.email)) diffFields.push('actor.email');
  } else markUnknown('actor.email');

  if (existing.target?.entityType !== expected.target.entityType) diffFields.push('target.entityType');
  if ((existing.target?.entityId ?? null) !== (expected.target.entityId ?? null)) diffFields.push('target.entityId');
  if (expected.target.parentEntityType !== undefined) {
    if (existing.target?.parentEntityType !== expected.target.parentEntityType) diffFields.push('target.parentEntityType');
    if ((existing.target?.parentEntityId ?? null) !== (expected.target.parentEntityId ?? null)) diffFields.push('target.parentEntityId');
  } else if (existing.target?.parentEntityType || existing.target?.parentEntityId) {
    markUnknown('target.parentEntity');
  }
  // Labels are mutable/display enrichment, not strict entity identity.

  const expectedChanges = sanitizeAuditChanges(expected.changes) ?? [];
  const existingChanges = Array.isArray(existing.changes) ? existing.changes : [];
  const existingByField = new Map(existingChanges.map((c) => [c.field, c]));
  const expectedFields = new Set(expectedChanges.map((c) => c.field));
  for (const change of expectedChanges) {
    const canonical = existingByField.get(change.field);
    if (!canonical) diffFields.push(`changes.${change.field}`);
    else if (stableStringify({ oldValue: canonical.oldValue ?? null, newValue: canonical.newValue ?? null }) !==
      stableStringify({ oldValue: change.oldValue ?? null, newValue: change.newValue ?? null })) {
      diffFields.push(`changes.${change.field}`);
    }
  }
  if (existingChanges.some((change) => !expectedFields.has(change.field))) markUnknown('changes.additionalCanonicalFields');
  if (!expectedChanges.length) markUnknown('changes');

  const allowedMetadata = new Set(sourceCollection ? METADATA_FIELDS[sourceCollection] ?? [] : []);
  const expectedMeta = sanitizeAuditMetadata(expected.metadata) ?? {};
  const existingMeta = existing.metadata && typeof existing.metadata === 'object' ? existing.metadata as Record<string, unknown> : {};
  for (const key of allowedMetadata) {
    const expectedValue = expectedMeta[key];
    const existingValue = existingMeta[key];
    if (expectedValue === undefined || expectedValue === null || expectedValue === '') {
      if (existingValue !== undefined && existingValue !== null && existingValue !== '') markUnknown(`metadata.${key}`);
      else markUnknown(`metadata.${key}`);
    } else if (existingValue === undefined || existingValue === null || existingValue === '') {
      diffFields.push(`metadata.${key}`);
    } else if (stableStringify(existingValue) !== stableStringify(expectedValue)) {
      diffFields.push(`metadata.${key}`);
    }
  }

  if (sourceCollection && REASON_SOURCES.has(sourceCollection)) {
    const expectedReason = typeof expected.reason === 'string' && expected.reason.trim() ? expected.reason.trim() : undefined;
    const existingReason = typeof existing.reason === 'string' && existing.reason.trim() ? existing.reason.trim() : undefined;
    if (expectedReason && existingReason && expectedReason !== existingReason) diffFields.push('reason');
    else if (!expectedReason || !existingReason) markUnknown('reason');
  } else markUnknown('reason');

  if (!sourceCollection || !sourceId) markUnknown('source');
  else if (existing.source?.collection !== sourceCollection || existing.source?.id !== sourceId) diffFields.push('source');

  const outcome: ProvenanceComparisonOutcome = diffFields.length ? 'DIFFERENT' : unknownFields.length ? 'UNKNOWN' : 'EQUAL';
  const diagnostic: ProvenanceComparisonDiagnostic = diffFields.length
    ? 'COMPARABLE_FIELD_MISMATCH'
    : unknownFields.length === 0
      ? 'COMPLETE_EQUIVALENCE'
      : !sourceCollection || !sourceId
        ? 'UNCOMPARABLE_EVENT'
        : 'PARTIAL_EQUIVALENCE';

  return { outcome, diagnostic, diffFields: [...new Set(diffFields)], unknownFields };
}
