import type { Request, Response, NextFunction } from 'express';
import type {
  IApiResponse,
  INotificationChannelStatus,
  INotificationLogListResult,
  INotificationTemplate,
  INotificationTemplatePreviewResult,
  NotificationChannel,
  NotificationDeliveryStatus,
} from '@thehomez/shared-types';
import { notificationAdminService } from '../services/notifications/notification-admin.service.js';

export class AdminNotificationsController {
  public async listTemplates(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const channel = req.query.channel as NotificationChannel | undefined;
      const rawActiveOnly = req.query.activeOnly as unknown;
      const activeOnly = typeof rawActiveOnly === 'boolean' ? rawActiveOnly : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;

      const templates = await notificationAdminService.listTemplates({ channel, activeOnly, search });
      const response: IApiResponse<INotificationTemplate[]> = { success: true, data: templates };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  }

  public async getTemplateById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const template = await notificationAdminService.getTemplateById(String(req.params.id));
      const response: IApiResponse<INotificationTemplate> = { success: true, data: template };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  }

  public async createTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const template = await notificationAdminService.createTemplate(req.body, req.user!.id);
      const response: IApiResponse<INotificationTemplate> = { success: true, data: template };
      res.status(201).json(response);
    } catch (err) {
      next(err);
    }
  }

  public async updateTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const template = await notificationAdminService.updateTemplate(
        String(req.params.id),
        req.body,
        req.user!.id,
      );
      const response: IApiResponse<INotificationTemplate> = { success: true, data: template };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  }

  public async previewTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = notificationAdminService.previewTemplate(req.body);
      const response: IApiResponse<INotificationTemplatePreviewResult> = {
        success: true,
        data: result,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  }

  public async getChannels(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const channels = notificationAdminService.getChannelStatuses();
      const response: IApiResponse<INotificationChannelStatus[]> = {
        success: true,
        data: channels,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  }

  public async listLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await notificationAdminService.listDeliveryLogs({
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        channel: req.query.channel as NotificationChannel | undefined,
        status: req.query.status as NotificationDeliveryStatus | undefined,
        eventCode: typeof req.query.eventCode === 'string' ? req.query.eventCode : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });
      const response: IApiResponse<INotificationLogListResult> = { success: true, data: result };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  }
}

export const adminNotificationsController = new AdminNotificationsController();
