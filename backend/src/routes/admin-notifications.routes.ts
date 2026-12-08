import { Router } from 'express';
import { PermissionCode } from '@thehomez/shared-types';
import { authenticate, authorize, staffOnlyGuard } from '../middleware/auth.middleware.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.middleware.js';
import { adminNotificationsController } from '../controllers/admin-notifications.controller.js';
import {
  createNotificationTemplateSchema,
  notificationLogQuerySchema,
  notificationTemplateIdParamSchema,
  notificationTemplateQuerySchema,
  previewNotificationTemplateSchema,
  updateNotificationTemplateSchema,
} from './admin-notifications.schemas.js';

export function createAdminNotificationsRouter(): Router {
  const router = Router();

  router.use(authenticate, staffOnlyGuard);

  router.get(
    '/channels',
    authorize([PermissionCode.SETTINGS_WRITE, PermissionCode.AUDIT_READ], { mode: 'ANY' }),
    (req, res, next) => adminNotificationsController.getChannels(req, res, next),
  );

  router.get(
    '/logs',
    authorize([PermissionCode.SETTINGS_WRITE, PermissionCode.AUDIT_READ], { mode: 'ANY' }),
    validateQuery(notificationLogQuerySchema),
    (req, res, next) => adminNotificationsController.listLogs(req, res, next),
  );

  router.get(
    '/templates',
    authorize([PermissionCode.SETTINGS_WRITE, PermissionCode.AUDIT_READ], { mode: 'ANY' }),
    validateQuery(notificationTemplateQuerySchema),
    (req, res, next) => adminNotificationsController.listTemplates(req, res, next),
  );

  router.get(
    '/templates/:id',
    authorize([PermissionCode.SETTINGS_WRITE, PermissionCode.AUDIT_READ], { mode: 'ANY' }),
    validateParams(notificationTemplateIdParamSchema),
    (req, res, next) => adminNotificationsController.getTemplateById(req, res, next),
  );

  router.post(
    '/templates/preview',
    authorize([PermissionCode.SETTINGS_WRITE, PermissionCode.AUDIT_READ], { mode: 'ANY' }),
    validateBody(previewNotificationTemplateSchema),
    (req, res, next) => adminNotificationsController.previewTemplate(req, res, next),
  );

  router.post(
    '/templates',
    authorize(PermissionCode.SETTINGS_WRITE),
    validateBody(createNotificationTemplateSchema),
    (req, res, next) => adminNotificationsController.createTemplate(req, res, next),
  );

  router.patch(
    '/templates/:id',
    authorize(PermissionCode.SETTINGS_WRITE),
    validateParams(notificationTemplateIdParamSchema),
    validateBody(updateNotificationTemplateSchema),
    (req, res, next) => adminNotificationsController.updateTemplate(req, res, next),
  );

  return router;
}
