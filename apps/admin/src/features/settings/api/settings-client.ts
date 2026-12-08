import type {
  IAuditLogListResult,
  IAuditLogQuery,
  IPlatformSettingsOverview,
} from '@thehomez/shared-types';
import { apiRequest } from '../../../services/api-client.js';

export interface AuditLogListParams extends IAuditLogQuery {
  signal?: AbortSignal;
}

function buildAuditQuery(params: IAuditLogQuery): string {
  const qs = new URLSearchParams();
  if (params.page !== undefined) qs.set('page', String(params.page));
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.startDate) qs.set('startDate', params.startDate);
  if (params.endDate) qs.set('endDate', params.endDate);
  if (params.action) qs.set('action', params.action);
  if (params.entityType) qs.set('entityType', params.entityType);
  if (params.entityId?.trim()) qs.set('entityId', params.entityId.trim());
  if (params.actorType) qs.set('actorType', params.actorType);
  if (params.actorId?.trim()) qs.set('actorId', params.actorId.trim());
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.sortBy) qs.set('sortBy', params.sortBy);
  if (params.sortOrder) qs.set('sortOrder', params.sortOrder);
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export const settingsClient = {
  getOverview(options?: { signal?: AbortSignal }): Promise<IPlatformSettingsOverview> {
    return apiRequest<IPlatformSettingsOverview>('/admin/settings/overview', {
      signal: options?.signal,
    });
  },

  listAuditLogs(params: AuditLogListParams = {}): Promise<IAuditLogListResult> {
    const { signal, ...query } = params;
    return apiRequest<IAuditLogListResult>(`/admin/settings/audit-logs${buildAuditQuery(query)}`, {
      signal,
    });
  },
};
