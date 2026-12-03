import type { IAuditLogDocument } from '../../../models/audit-log.model.js';
import type { RecordAuditEventInput } from '../audit-log.service.js';
import { sanitizeAuditMetadata, sanitizeAuditChanges } from '../audit-redaction.js';

export interface ProvenanceComparisonResult {
  match: boolean;
  diffFields: string[];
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

/**
 * Compares an existing canonical AuditLogModel document against an expected mapped event.
 * Enforces exact BSON millisecond timestamp equality and compares action, actor, target,
 * sanitized changes, and sanitized metadata.
 */
export function verifyCanonicalEquivalence(
  existing: Pick<IAuditLogDocument, 'action' | 'timestamp' | 'actor' | 'target' | 'changes' | 'metadata'>,
  expected: RecordAuditEventInput,
): ProvenanceComparisonResult {
  const diffFields: string[] = [];

  if (existing.action !== expected.action) {
    diffFields.push('action');
  }

  const existingMs = existing.timestamp instanceof Date ? existing.timestamp.getTime() : NaN;
  const expectedMs = expected.timestamp instanceof Date ? expected.timestamp.getTime() : NaN;
  if (!Number.isFinite(existingMs) || !Number.isFinite(expectedMs) || existingMs !== expectedMs) {
    diffFields.push('timestamp');
  }

  // Actor comparison
  if ((existing.actor?.id ?? null) !== (expected.actor.id ?? null)) {
    diffFields.push('actor.id');
  }
  if (existing.actor?.type !== expected.actor.type) {
    diffFields.push('actor.type');
  }
  if ((existing.actor?.role ?? undefined) !== (expected.actor.role ?? undefined)) {
    diffFields.push('actor.role');
  }
  const expectedEmail = expected.actor.email ? expected.actor.email.trim().toLowerCase() : null;
  const existingEmail = existing.actor?.email ? existing.actor.email.trim().toLowerCase() : null;
  if (existingEmail !== expectedEmail) {
    diffFields.push('actor.email');
  }

  // Target comparison
  if (existing.target?.entityType !== expected.target.entityType) {
    diffFields.push('target.entityType');
  }
  if ((existing.target?.entityId ?? null) !== (expected.target.entityId ?? null)) {
    diffFields.push('target.entityId');
  }
  if ((existing.target?.parentEntityType ?? undefined) !== (expected.target.parentEntityType ?? undefined)) {
    diffFields.push('target.parentEntityType');
  }
  if ((existing.target?.parentEntityId ?? null) !== (expected.target.parentEntityId ?? null)) {
    diffFields.push('target.parentEntityId');
  }

  // Canonical changes comparison
  const sanitizedExpectedChanges = sanitizeAuditChanges(expected.changes) ?? [];
  const existingChanges = Array.isArray(existing.changes)
    ? existing.changes.map((c) => ({
        field: c.field,
        oldValue: c.oldValue,
        newValue: c.newValue,
      }))
    : [];
  if (stableStringify(existingChanges) !== stableStringify(sanitizedExpectedChanges)) {
    diffFields.push('changes');
  }

  // Permitted metadata comparison
  const sanitizedExpectedMeta = sanitizeAuditMetadata(expected.metadata) ?? {};
  const existingMetaObj: Record<string, unknown> = {};
  if (existing.metadata && typeof existing.metadata === 'object') {
    for (const [k, v] of Object.entries(existing.metadata)) {
      if (v !== undefined && v !== null) {
        existingMetaObj[k] = v;
      }
    }
  }
  const expectedMetaObj: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(sanitizedExpectedMeta)) {
    if (v !== undefined && v !== null) {
      expectedMetaObj[k] = v;
    }
  }
  if (stableStringify(existingMetaObj) !== stableStringify(expectedMetaObj)) {
    diffFields.push('metadata');
  }

  return {
    match: diffFields.length === 0,
    diffFields,
  };
}
