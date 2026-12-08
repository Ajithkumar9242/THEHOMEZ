/**
 * Audit & Regulatory Compliance Contracts
 *
 * Core contracts for the canonical centralized audit log system (Approach B).
 * Enforces strict TypeScript types without Schema.Types.Mixed or arbitrary JSON.
 */

/**
 * Approved operational, administrative, and system audit actions.
 * Strictly covers verified historical sources, administrative mutations,
 * and service area configuration.
 * Speculative event types for excluded modules are strictly prohibited.
 */
export type AuditAction =
  // Partner Management & Compliance
  | 'PARTNER_STATUS_CHANGED'
  | 'PARTNER_SERVICE_AREAS_ASSIGNED'
  | 'PARTNER_AVAILABILITY_OVERRIDE'
  | 'PARTNER_PROFILE_UPDATED'
  | 'PARTNER_OPERATOR_CREDENTIALS_UPDATED'
  | 'PARTNER_REACTIVATED'
  | 'PARTNER_REACTIVATION_WAIVER_GRANTED'
  | 'PARTNER_DOCUMENT_UPLOADED'
  | 'PARTNER_DOCUMENT_STATUS_CHANGED'
  | 'PARTNER_DOCUMENT_DELETED'
  | 'PARTNER_DOCUMENT_ACCESSED'
  | 'PARTNER_DOCUMENT_MANUAL_SECURITY_OVERRIDE_GRANTED'
  | 'PARTNER_DOCUMENT_SCAN_RESULT_RECORDED'
  | 'PARTNER_DOCUMENT_RETROACTIVE_INFECTION_DETECTED'
  | 'STORAGE_TAG_HEALED'
  | 'STORAGE_CLEANUP_JOB_RETRY_TRIGGERED'
  // Partner Application Lifecycle
  | 'APPLICATION_SUBMITTED'
  | 'APPLICATION_STATUS_CHANGED'
  | 'APPLICATION_ASSIGNED'
  | 'APPLICATION_APPROVED'
  | 'APPLICATION_REJECTED'
  | 'APPLICATION_REFUSED'
  | 'APPLICATION_WITHDRAWN'
  // Customer & B2B Verification
  | 'CUSTOMER_STATUS_CHANGED'
  | 'CUSTOMER_B2B_VERIFIED'
  | 'CUSTOMER_B2B_REVOKED'
  // Order & Fulfilment Operations
  | 'ORDER_CANCELLED'
  | 'PARTNER_REASSIGNED'
  | 'FULFILMENT_STATUS_UPDATED'
  | 'ORDER_STATUS_UPDATED'
  | 'PAYMENT_STATUS_UPDATED'
  // Catalog Pricing & Price History
  | 'PRICING_CREATED'
  | 'PRICING_UPDATED'
  | 'PRICING_DEACTIVATED'
  // Partner Product Availability
  | 'PARTNER_AVAILABILITY_UPDATED'
  // Service Area & Logistics Configuration (AUD-5 Planned)
  | 'SERVICE_AREA_ACTIVATED'
  | 'SERVICE_AREA_DEACTIVATED'
  | 'PRODUCT_PUBLICATION_SCHEDULED'
  | 'PRODUCT_PUBLICATION_SCHEDULE_UPDATED'
  | 'PRODUCT_PUBLICATION_SCHEDULE_CANCELLED'
  | 'PRODUCT_SCHEDULED_PUBLICATION_COMPLETED'
  // Notification Template Governance (FR-NOTIF-003 / FR-ADM-008)
  | 'NOTIFICATION_TEMPLATE_CREATED'
  | 'NOTIFICATION_TEMPLATE_UPDATED';

/**
 * Entity domain classifications participating in the centralized audit ledger.
 */
export type AuditEntityType =
  | 'PARTNER'
  | 'PARTNER_APPLICATION'
  | 'CUSTOMER'
  | 'ORDER'
  | 'FULFILMENT_UNIT'
  | 'PRICING'
  | 'PARTNER_AVAILABILITY'
  | 'SERVICE_AREA'
  | 'SYSTEM_STORAGE'
  | 'PRODUCT'
  | 'NOTIFICATION_TEMPLATE';

/**
 * Actor classifications distinguishing human staff, external partners, customers, and autonomous system tasks.
 */
export type AuditActorType = 'STAFF' | 'PARTNER' | 'CUSTOMER' | 'SYSTEM';

/**
 * System and operational roles assigned to the acting principal.
 */
export type AuditActorRole =
  | 'SUPER_ADMIN'
  | 'OPS_MANAGER'
  | 'CATALOG_MANAGER'
  | 'PARTNER_MANAGER'
  | 'FINANCE_OFFICER'
  | 'SUPPORT'
  | 'PARTNER_OPERATOR'
  | 'SYSTEM'
  | 'CUSTOMER'
  | 'UNKNOWN';

/**
 * Identity structure of the principal responsible for the mutation.
 * Supports unresolved historical actors without fabricating synthetic accounts.
 */
export interface IAuditActor {
  /** 24-character hexadecimal MongoDB ObjectId string, or null for system/unresolved principals */
  id: string | null;
  /** Broad actor classification */
  type: AuditActorType;
  /** Granular system role or 'UNKNOWN' */
  role?: AuditActorRole | string;
  /** Authenticated user email, or null if deleted/unresolved/system */
  email?: string | null;
  /** Display name, or null if deleted/unresolved/system */
  name?: string | null;
}

/**
 * Target entity affected by the audited operation.
 */
export interface IAuditTarget {
  /** Primary entity classification */
  entityType: AuditEntityType;
  /** 24-character hexadecimal MongoDB ObjectId string, or null for global system mutations */
  entityId: string | null;
  /** Optional parent entity classification (e.g., 'ORDER' for fulfilment unit, 'PARTNER' for document) */
  parentEntityType?: AuditEntityType;
  /** 24-character hexadecimal MongoDB ObjectId string of the parent container */
  parentEntityId?: string | null;
  /** Human-readable label or business identifier (e.g. Order #, Partner business name) */
  label?: string;
}

/**
 * Bounded scalar values permitted within audit deltas.
 */
export type AuditScalarValue = string | number | boolean | null;

/**
 * Bounded structured tier representing pricing volume thresholds without arbitrary JSON.
 * Strictly limited to flat key-value pairs of depth 1.
 */
export interface AuditStructuredTier {
  minQuantity: string | number;
  pricePaise: number;
  [key: string]: AuditScalarValue;
}

/**
 * Permitted field change value types.
 * Strictly bounds data to scalar values, arrays of scalars, or arrays of structured tiers.
 */
export type AuditChangeValue =
  | AuditScalarValue
  | AuditScalarValue[]
  | AuditStructuredTier[];

/**
 * Discrete typed field modification delta.
 */
export interface AuditFieldChange {
  /** Modified field name (alphanumeric with dots or underscores, max 128 chars) */
  field: string;
  /** Previous value before mutation */
  oldValue: AuditChangeValue;
  /** New value after mutation */
  newValue: AuditChangeValue;
}

/**
 * Verified historical source collection identities.
 */
export type AuditProvenanceSourceCollection =
  | 'partner_audit_logs'
  | 'customer_audit_logs'
  | 'order_audit_logs'
  | 'price_history'
  | 'partner_availability_history'
  | 'partner_applications.auditHistory';

/**
 * Provenance tracking for records migrated from legacy historical stores.
 * Both fields must be present together on migrated records; both are omitted for runtime events.
 */
export interface IAuditProvenance {
  /** Source collection name */
  collection: AuditProvenanceSourceCollection | string;
  /** Original document or subdocument 24-character hexadecimal string ObjectId */
  id: string;
}

/**
 * Canonical Audit Log Entry Data Transfer Object (DTO).
 * Formatted for API responses and client consumption.
 */
export interface AuditLogEntryDTO {
  /** Canonical audit log record ID (24-character hex string) */
  id: string;
  /** Discrete event timestamp (ISO 8601 UTC string) */
  timestamp: string;
  /** Executed audit action code */
  action: AuditAction;
  /** Principal who initiated or executed the mutation */
  actor: IAuditActor;
  /** Target entity modified by the mutation */
  target: IAuditTarget;
  /** Mandatory or optional human-readable justification */
  reason?: string;
  /** Bounded field-level changes */
  changes?: AuditFieldChange[];
  /** Non-sensitive operational metadata */
  metadata?: {
    ipAddress?: string | null;
    userAgent?: string | null;
    correlationId?: string | null;
    channel?: string | null;
    [key: string]: AuditScalarValue | undefined;
  };
  /** Migration provenance (if backfilled from legacy store) */
  source?: IAuditProvenance;
  /** Record creation timestamp in audit collection (ISO 8601 UTC string) */
  createdAt: string;
}

/**
 * Query criteria for searching and filtering audit log entries.
 */
export interface IAuditLogQuery {
  page?: number;
  limit?: number;
  startDate?: string;
  endDate?: string;
  action?: AuditAction;
  entityType?: AuditEntityType;
  entityId?: string;
  actorId?: string;
  actorType?: AuditActorType;
  search?: string;
  sortBy?: 'timestamp';
  sortOrder?: 'asc' | 'desc';
}

export interface IAuditLogListResult {
  items: AuditLogEntryDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface IPendingBusinessDecisionItem {
  decisionId: number;
  title: string;
  status: 'PROPOSED' | 'TBD';
  owner: string;
  blockedScope: string;
}

export interface IPlatformSettingsOverview {
  runtime: {
    environment: string;
    schedulingTimezone: string;
    maxQuantityPrecision: number;
    otpProvider: string;
    storageProvider: string;
    rateLimitWindowMs: number;
    rateLimitMaxRequests: number;
  };
  pendingDecisions: IPendingBusinessDecisionItem[];
}
