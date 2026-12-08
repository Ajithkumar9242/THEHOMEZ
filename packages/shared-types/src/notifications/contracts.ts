/**
 * Notifications Administration Contracts (FR-NOTIF-002..004, FR-ADM-008)
 *
 * Strictly limited to SRS-documented channels (SMS via MSG91, PUSH via FCM, EMAIL via Brevo/SMTP)
 * and configurable event-specific variable templates. Consent and language preferences remain TBD
 * under Business Decision #18.
 */

export type NotificationChannel = 'SMS' | 'EMAIL' | 'PUSH';

export type NotificationDeliveryStatus = 'SENT' | 'FAILED' | 'SKIPPED' | 'STUBBED';

export interface INotificationTemplate {
  id: string;
  code: string;
  eventCode: string;
  name: string;
  channel: NotificationChannel;
  subject?: string;
  body: string;
  variables: string[];
  providerTemplateId?: string;
  isActive: boolean;
  version: number;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ICreateNotificationTemplateDto {
  code: string;
  eventCode: string;
  name: string;
  channel: NotificationChannel;
  subject?: string;
  body: string;
  variables: string[];
  providerTemplateId?: string;
  isActive?: boolean;
}

export interface IUpdateNotificationTemplateDto {
  name?: string;
  subject?: string;
  body?: string;
  variables?: string[];
  providerTemplateId?: string;
  isActive?: boolean;
}

export interface INotificationTemplatePreviewDto {
  subject?: string;
  body: string;
  variables: string[];
  sampleValues: Record<string, string>;
}

export interface INotificationTemplatePreviewResult {
  renderedSubject?: string;
  renderedBody: string;
  missingVariables: string[];
}

export interface INotificationChannelStatus {
  channel: NotificationChannel;
  provider: string;
  status: 'CONFIGURED' | 'STUB' | 'NOT_CONFIGURED';
  notes: string;
}

export interface INotificationLogEntry {
  id: string;
  templateCode?: string;
  eventCode: string;
  channel: NotificationChannel;
  provider: string;
  status: NotificationDeliveryStatus;
  recipientMasked: string;
  providerMessageId?: string;
  errorCode?: string;
  errorMessage?: string;
  timestamp: string;
}

export interface INotificationLogListResult {
  items: INotificationLogEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
