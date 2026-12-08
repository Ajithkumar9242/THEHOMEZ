import type { IReportFilterDto, IReportOverviewDto } from '@thehomez/shared-types';
import { apiFetch, apiRequest } from '../../../services/api-client.js';

function buildReportQuery(filters: IReportFilterDto): string {
  const qs = new URLSearchParams();
  if (filters.dateRange) qs.set('dateRange', filters.dateRange);
  if (filters.startDate) qs.set('startDate', filters.startDate);
  if (filters.endDate) qs.set('endDate', filters.endDate);
  if (filters.serviceAreaId?.trim()) qs.set('serviceAreaId', filters.serviceAreaId.trim());
  if (filters.customerSegment) qs.set('customerSegment', filters.customerSegment);
  if (filters.partnerId?.trim()) qs.set('partnerId', filters.partnerId.trim());
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export const reportsClient = {
  getOverview(
    filters: IReportFilterDto = {},
    options?: { signal?: AbortSignal },
  ): Promise<IReportOverviewDto> {
    return apiRequest<IReportOverviewDto>(`/admin/reports/overview${buildReportQuery(filters)}`, {
      signal: options?.signal,
    });
  },

  async downloadCsv(filters: IReportFilterDto = {}): Promise<string> {
    const res = await apiFetch(`/admin/reports/export${buildReportQuery(filters)}`);
    if (!res.ok) {
      throw new Error(`Export failed with status ${res.status}`);
    }
    return res.text();
  },
};
