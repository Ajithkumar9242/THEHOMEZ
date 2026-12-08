import { Types } from 'mongoose';
import type {
  ICreateNotificationTemplateDto,
  INotificationChannelStatus,
  INotificationLogEntry,
  INotificationLogListResult,
  INotificationTemplate,
  INotificationTemplatePreviewDto,
  INotificationTemplatePreviewResult,
  IUpdateNotificationTemplateDto,
  NotificationChannel,
  NotificationDeliveryStatus,
} from '@thehomez/shared-types';
import { getConfig } from '../../config/env.js';
import { withTransaction } from '../../database/transaction.js';
import {
  NotificationTemplateModel,
  type INotificationTemplateDocument,
} from '../../models/notification-template.model.js';
import {
  NotificationLogModel,
  type INotificationLogDocument,
} from '../../models/notification-log.model.js';
import { AuditLogService } from '../audit/audit-log.service.js';

export class NotificationAdminError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'NotificationAdminError';
  }
}

const PLACEHOLDER_REGEX = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

function extractPlaceholders(text?: string): string[] {
  if (!text) return [];
  const found = new Set<string>();
  for (const match of text.matchAll(PLACEHOLDER_REGEX)) {
    if (match[1]) found.add(match[1]);
  }
  return Array.from(found);
}

function renderTemplateText(text: string, values: Record<string, string>): string {
  return text.replace(PLACEHOLDER_REGEX, (full, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key]! : full,
  );
}

function normalizeVariables(variables: string[]): string[] {
  const unique = new Set<string>();
  for (const v of variables) {
    const trimmed = v.trim();
    if (trimmed) unique.add(trimmed);
  }
  return Array.from(unique);
}

function validateChannelAndPlaceholders(
  channel: NotificationChannel,
  subject: string | undefined,
  body: string,
  variables: string[],
): void {
  if ((channel === 'EMAIL' || channel === 'PUSH') && (!subject || subject.trim().length === 0)) {
    throw new NotificationAdminError(
      `${channel} templates require a non-empty subject/title`,
      'TEMPLATE_SUBJECT_REQUIRED',
      400,
    );
  }

  const declared = new Set(variables);
  const used = [...extractPlaceholders(subject), ...extractPlaceholders(body)];
  const undeclared = used.filter((v) => !declared.has(v));
  if (undeclared.length > 0) {
    throw new NotificationAdminError(
      `Template uses undeclared variables: ${undeclared.join(', ')}`,
      'UNDECLARED_TEMPLATE_VARIABLES',
      400,
    );
  }
}

export class NotificationAdminService {
  public static toTemplateDto(doc: INotificationTemplateDocument): INotificationTemplate {
    return {
      id: doc._id.toString(),
      code: doc.code,
      eventCode: doc.eventCode,
      name: doc.name,
      channel: doc.channel,
      subject: doc.subject,
      body: doc.body,
      variables: doc.variables,
      providerTemplateId: doc.providerTemplateId,
      isActive: doc.isActive,
      version: doc.version,
      createdBy: doc.createdBy.toString(),
      updatedBy: doc.updatedBy.toString(),
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  }

  public static toLogDto(doc: INotificationLogDocument): INotificationLogEntry {
    return {
      id: doc._id.toString(),
      templateCode: doc.templateCode,
      eventCode: doc.eventCode,
      channel: doc.channel,
      provider: doc.provider,
      status: doc.status,
      recipientMasked: doc.recipientMasked,
      providerMessageId: doc.providerMessageId,
      errorCode: doc.errorCode,
      errorMessage: doc.errorMessage,
      timestamp: doc.timestamp.toISOString(),
    };
  }

  public async listTemplates(query?: {
    channel?: NotificationChannel;
    activeOnly?: boolean;
    search?: string;
  }): Promise<INotificationTemplate[]> {
    const filter: Record<string, unknown> = {};
    if (query?.channel) filter.channel = query.channel;
    if (query?.activeOnly === true) filter.isActive = true;
    if (query?.search && query.search.trim().length > 0) {
      const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      filter.$or = [{ code: regex }, { eventCode: regex }, { name: regex }];
    }

    const docs = await NotificationTemplateModel.find(filter).sort({ code: 1 });
    return docs.map((d) => NotificationAdminService.toTemplateDto(d));
  }

  public async getTemplateById(id: string): Promise<INotificationTemplate> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotificationAdminError('Invalid template ID', 'VALIDATION_ERROR', 400);
    }
    const doc = await NotificationTemplateModel.findById(id);
    if (!doc) {
      throw new NotificationAdminError('Notification template not found', 'TEMPLATE_NOT_FOUND', 404);
    }
    return NotificationAdminService.toTemplateDto(doc);
  }

  public async createTemplate(
    dto: ICreateNotificationTemplateDto,
    userId: string,
  ): Promise<INotificationTemplate> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotificationAdminError('Invalid actor ID', 'VALIDATION_ERROR', 400);
    }
    const code = dto.code.trim().toUpperCase();
    const eventCode = dto.eventCode.trim().toUpperCase();
    const variables = normalizeVariables(dto.variables);
    const subject = dto.subject?.trim() || undefined;
    const body = dto.body.trim();

    validateChannelAndPlaceholders(dto.channel, subject, body, variables);

    return withTransaction(async (session) => {
      const existing = await NotificationTemplateModel.findOne({ code }).session(session);
      if (existing) {
        throw new NotificationAdminError(
          `Notification template with code "${code}" already exists`,
          'TEMPLATE_CODE_ALREADY_EXISTS',
          409,
        );
      }

      const actorObjId = new Types.ObjectId(userId);
      const [created] = await NotificationTemplateModel.create(
        [
          {
            code,
            eventCode,
            name: dto.name.trim(),
            channel: dto.channel,
            subject,
            body,
            variables,
            providerTemplateId: dto.providerTemplateId?.trim() || undefined,
            isActive: dto.isActive !== false,
            version: 1,
            createdBy: actorObjId,
            updatedBy: actorObjId,
          },
        ],
        { session },
      );

      if (!created) {
        throw new NotificationAdminError('Failed to create template', 'INTERNAL_ERROR', 500);
      }

      await AuditLogService.recordEvent(
        {
          action: 'NOTIFICATION_TEMPLATE_CREATED',
          actor: { id: userId, type: 'STAFF' },
          target: {
            entityType: 'NOTIFICATION_TEMPLATE',
            entityId: created._id.toString(),
            label: `${created.code} (${created.channel})`,
          },
          changes: [
            { field: 'code', oldValue: null, newValue: created.code },
            { field: 'eventCode', oldValue: null, newValue: created.eventCode },
            { field: 'channel', oldValue: null, newValue: created.channel },
            { field: 'isActive', oldValue: null, newValue: created.isActive },
          ],
        },
        { session },
      );

      return NotificationAdminService.toTemplateDto(created);
    });
  }

  public async updateTemplate(
    id: string,
    dto: IUpdateNotificationTemplateDto,
    userId: string,
  ): Promise<INotificationTemplate> {
    if (!Types.ObjectId.isValid(id) || !Types.ObjectId.isValid(userId)) {
      throw new NotificationAdminError('Invalid ID format', 'VALIDATION_ERROR', 400);
    }

    return withTransaction(async (session) => {
      const doc = await NotificationTemplateModel.findOneAndUpdate(
        { _id: id },
        { $inc: { version: 1 } },
        { session, new: true },
      );
      if (!doc) {
        throw new NotificationAdminError('Notification template not found', 'TEMPLATE_NOT_FOUND', 404);
      }

      const nextName = dto.name !== undefined ? dto.name.trim() : doc.name;
      const nextSubject = dto.subject !== undefined ? dto.subject.trim() || undefined : doc.subject;
      const nextBody = dto.body !== undefined ? dto.body.trim() : doc.body;
      const nextVariables =
        dto.variables !== undefined ? normalizeVariables(dto.variables) : doc.variables;
      const nextProviderTemplateId =
        dto.providerTemplateId !== undefined
          ? dto.providerTemplateId.trim() || undefined
          : doc.providerTemplateId;
      const nextIsActive = dto.isActive !== undefined ? dto.isActive : doc.isActive;

      validateChannelAndPlaceholders(doc.channel, nextSubject, nextBody, nextVariables);

      const changes: { field: string; oldValue: string | boolean | null; newValue: string | boolean | null }[] = [];
      if (nextName !== doc.name) changes.push({ field: 'name', oldValue: doc.name, newValue: nextName });
      if (nextSubject !== doc.subject) changes.push({ field: 'subject', oldValue: doc.subject ?? null, newValue: nextSubject ?? null });
      if (nextBody !== doc.body) changes.push({ field: 'body', oldValue: doc.body, newValue: nextBody });
      if (nextIsActive !== doc.isActive) changes.push({ field: 'isActive', oldValue: doc.isActive, newValue: nextIsActive });
      if (nextProviderTemplateId !== doc.providerTemplateId) {
        changes.push({
          field: 'providerTemplateId',
          oldValue: doc.providerTemplateId ?? null,
          newValue: nextProviderTemplateId ?? null,
        });
      }

      doc.name = nextName;
      doc.subject = nextSubject;
      doc.body = nextBody;
      doc.variables = nextVariables;
      doc.providerTemplateId = nextProviderTemplateId;
      doc.isActive = nextIsActive;
      doc.updatedBy = new Types.ObjectId(userId);
      await doc.save({ session });

      await AuditLogService.recordEvent(
        {
          action: 'NOTIFICATION_TEMPLATE_UPDATED',
          actor: { id: userId, type: 'STAFF' },
          target: {
            entityType: 'NOTIFICATION_TEMPLATE',
            entityId: doc._id.toString(),
            label: `${doc.code} (${doc.channel})`,
          },
          changes,
        },
        { session },
      );

      return NotificationAdminService.toTemplateDto(doc);
    });
  }

  public previewTemplate(dto: INotificationTemplatePreviewDto): INotificationTemplatePreviewResult {
    const declared = normalizeVariables(dto.variables);
    const used = Array.from(
      new Set([...extractPlaceholders(dto.subject), ...extractPlaceholders(dto.body)]),
    );
    const undeclared = used.filter((v) => !declared.includes(v));
    if (undeclared.length > 0) {
      throw new NotificationAdminError(
        `Preview uses undeclared variables: ${undeclared.join(', ')}`,
        'UNDECLARED_TEMPLATE_VARIABLES',
        400,
      );
    }

    const missingVariables = used.filter(
      (v) => !Object.prototype.hasOwnProperty.call(dto.sampleValues, v),
    );

    return {
      renderedSubject: dto.subject ? renderTemplateText(dto.subject, dto.sampleValues) : undefined,
      renderedBody: renderTemplateText(dto.body, dto.sampleValues),
      missingVariables,
    };
  }

  public getChannelStatuses(): INotificationChannelStatus[] {
    const config = getConfig();
    const smsConfigured =
      config.auth.otp.provider === 'msg91' && Boolean(config.auth.otp.msg91?.authKey);

    return [
      {
        channel: 'SMS',
        provider: config.auth.otp.provider === 'msg91' ? 'MSG91' : 'Mock OTP Provider',
        status: smsConfigured ? 'STUB' : 'NOT_CONFIGURED',
        notes: smsConfigured
          ? 'MSG91 credentials present; adapter operates as validated stub pending live carrier activation.'
          : 'Running in mock/development mode; live MSG91 SMS dispatch not active.',
      },
      {
        channel: 'EMAIL',
        provider: 'Brevo / SMTP',
        status: 'NOT_CONFIGURED',
        notes: 'Email adapter scheduled for Phase 2 notification dispatcher integration.',
      },
      {
        channel: 'PUSH',
        provider: 'Firebase Cloud Messaging (FCM)',
        status: 'NOT_CONFIGURED',
        notes: 'FCM push adapter scheduled for Phase 2/3 real-time alert integration.',
      },
    ];
  }

  public async listDeliveryLogs(query: {
    page?: number;
    limit?: number;
    channel?: NotificationChannel;
    status?: NotificationDeliveryStatus;
    eventCode?: string;
    search?: string;
  }): Promise<INotificationLogListResult> {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.max(1, Math.min(100, Number(query.limit ?? 25)));
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {};
    if (query.channel) filter.channel = query.channel;
    if (query.status) filter.status = query.status;
    if (query.eventCode?.trim()) filter.eventCode = query.eventCode.trim().toUpperCase();
    if (query.search?.trim()) {
      const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      filter.$or = [
        { templateCode: regex },
        { eventCode: regex },
        { recipientMasked: regex },
        { provider: regex },
      ];
    }

    const [docs, total] = await Promise.all([
      NotificationLogModel.find(filter).sort({ timestamp: -1, _id: -1 }).skip(skip).limit(limit),
      NotificationLogModel.countDocuments(filter),
    ]);

    return {
      items: docs.map((d) => NotificationAdminService.toLogDto(d)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }
}

export const notificationAdminService = new NotificationAdminService();
