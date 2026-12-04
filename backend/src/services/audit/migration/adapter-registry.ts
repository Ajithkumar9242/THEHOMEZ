import type { AuditProvenanceSourceCollection } from '@thehomez/shared-types';
import type { IHistoricalAuditSourceAdapter } from './types.js';
import { partnerAuditSourceAdapter } from './adapters/partner-audit.adapter.js';
import { customerAuditSourceAdapter } from './adapters/customer-audit.adapter.js';
import { orderAuditSourceAdapter } from './adapters/order-audit.adapter.js';
import { priceHistorySourceAdapter } from './adapters/price-history.adapter.js';
import { partnerAvailabilitySourceAdapter } from './adapters/partner-availability.adapter.js';
import { partnerApplicationSourceAdapter } from './adapters/partner-application.adapter.js';

export const DEFAULT_ADAPTERS: Record<
  AuditProvenanceSourceCollection,
  IHistoricalAuditSourceAdapter<any>
> = {
  partner_audit_logs: partnerAuditSourceAdapter,
  customer_audit_logs: customerAuditSourceAdapter,
  order_audit_logs: orderAuditSourceAdapter,
  price_history: priceHistorySourceAdapter,
  partner_availability_history: partnerAvailabilitySourceAdapter,
  'partner_applications.auditHistory': partnerApplicationSourceAdapter,
};
