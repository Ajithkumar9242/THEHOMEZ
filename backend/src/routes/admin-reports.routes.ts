import { Router } from 'express';
import { PermissionCode } from '@thehomez/shared-types';
import { authenticate, authorize, staffOnlyGuard } from '../middleware/auth.middleware.js';
import { validateQuery } from '../middleware/validate.middleware.js';
import { adminReportsController } from '../controllers/admin-reports.controller.js';
import { adminReportsQuerySchema } from './admin-reports.schemas.js';

export function createAdminReportsRouter(): Router {
  const router = Router();

  router.use(
    authenticate,
    staffOnlyGuard,
    authorize(
      [
        PermissionCode.AUDIT_READ,
        PermissionCode.ORDER_READ,
        PermissionCode.PARTNER_READ,
        PermissionCode.FINANCE_READ,
      ],
      { mode: 'ANY' },
    ),
  );

  router.get('/overview', validateQuery(adminReportsQuerySchema), (req, res, next) =>
    adminReportsController.getOverview(req, res, next),
  );

  router.get('/export', validateQuery(adminReportsQuerySchema), (req, res, next) =>
    adminReportsController.exportCsv(req, res, next),
  );

  return router;
}
