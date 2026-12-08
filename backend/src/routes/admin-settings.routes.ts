import { Router } from 'express';
import { PermissionCode } from '@thehomez/shared-types';
import { authenticate, authorize, staffOnlyGuard } from '../middleware/auth.middleware.js';
import { validateQuery } from '../middleware/validate.middleware.js';
import { adminSettingsController } from '../controllers/admin-settings.controller.js';
import { auditLogQuerySchema } from './admin-settings.schemas.js';

export function createAdminSettingsRouter(): Router {
  const router = Router();

  router.use(authenticate, staffOnlyGuard);

  /**
   * GET /api/v1/admin/settings/overview
   * Non-secret runtime governance posture & pending business decisions register.
   */
  router.get(
    '/overview',
    authorize([PermissionCode.SETTINGS_WRITE, PermissionCode.AUDIT_READ, PermissionCode.RBAC_MANAGE], {
      mode: 'ANY',
    }),
    (req, res, next) => adminSettingsController.getOverview(req, res, next),
  );

  /**
   * GET /api/v1/admin/settings/audit-logs
   * Searchable, paginated, tamper-resistant audit log explorer (FR-SET-004).
   */
  router.get(
    '/audit-logs',
    authorize(PermissionCode.AUDIT_READ),
    validateQuery(auditLogQuerySchema),
    (req, res, next) => adminSettingsController.getAuditLogs(req, res, next),
  );

  return router;
}
