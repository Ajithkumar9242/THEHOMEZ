import type {
  ICreateNotificationTemplateDto,
  INotificationChannelStatus,
  INotificationLogListResult,
  INotificationTemplate,
  INotificationTemplatePreviewDto,
  INotificationTemplatePreviewResult,
  IUpdateNotificationTemplateDto,
  NotificationChannel,
  NotificationDeliveryStatus,
} from '@thehomez/shared-types';
import { apiRequest } from '../../../services/api-client.js';

export const notificationsClient = {
  listTemplates(params?: {
    channel?: NotificationChannel;
    activeOnly?: boolean;
    search?: string;
    signal?: AbortSignal;
  }): Promise<INotificationTemplate[]> {
    const qs = new URLSearchParams();
    if (params?.channel) qs.set('channel', params.channel);
    if (params?.activeOnly !== undefined) qs.set('activeOnly', String(params.activeOnly));
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<INotificationTemplate[]>(`/admin/notifications/templates${suffix}`, {
      signal: params?.signal,
    });
  },

  createTemplate(dto: ICreateNotificationTemplateDto): Promise<INotificationTemplate> {
    return apiRequest<INotificationTemplate>('/admin/notifications/templates', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  },

  updateTemplate(id: string, dto: IUpdateNotificationTemplateDto): Promise<INotificationTemplate> {
    return apiRequest<INotificationTemplate>(`/admin/notifications/templates/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  },

  previewTemplate(dto: INotificationTemplatePreviewDto): Promise<INotificationTemplatePreviewResult> {
    return apiRequest<INotificationTemplatePreviewResult>('/admin/notifications/templates/preview', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  },

  getChannels(options?: { signal?: AbortSignal }): Promise<INotificationChannelStatus[]> {
    return apiRequest<INotificationChannelStatus[]>('/admin/notifications/channels', {
      signal: options?.signal,
    });
  },

  listLogs(params?: {
    page?: number;
    limit?: number;
    channel?: NotificationChannel;
    status?: NotificationDeliveryStatus;
    eventCode?: string;
    search?: string;
    signal?: AbortSignal;
  }): Promise<INotificationLogListResult> {
    const qs = new URLSearchParams();
    if (params?.page !== undefined) qs.set('page', String(params.page));
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.channel) qs.set('channel', params.channel);
    if (params?.status) qs.set('status', params.status);
    if (params?.eventCode?.trim()) qs.set('eventCode', params.eventCode.trim());
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<INotificationLogListResult>(`/admin/notifications/logs${suffix}`, {
      signal: params?.signal,
    });
  },
};
