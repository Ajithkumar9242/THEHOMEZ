import { Router } from 'express';
import { PermissionCode } from '@thehomez/shared-types';
import {
  authenticate,
  authorize,
  staffOnlyGuard,
  validateQuery,
  validateParams,
  validateBody,
  createApiRateLimiter,
} from '../middleware/index.js';
import {
  type AdminOrderController,
  adminOrderController,
} from '../controllers/admin-order.controller.js';
import {
  adminOrderQuerySchema,
  adminOrderIdParamSchema,
  adminFulfilmentUnitIdParamSchema,
  adminCancelOrderSchema,
  adminReassignPartnerSchema,
  adminUpdateFulfilmentStatusSchema,
} from './admin-order.schemas.js';

/**
 * Creates and configures the Express router for administrative order operations.
 * Base path: /api/v1/admin/orders
 */
export function createAdminOrderRouter(
  controller: AdminOrderController = adminOrderController,
): Router {
  const router = Router();
  const apiLimiter = createApiRateLimiter();

  // API 1: List order directory with server-side pagination, search, and filtering
  router.get(
    '/',
    apiLimiter,
    authenticate,
    staffOnlyGuard,
    authorize(PermissionCode.ORDER_READ),
    validateQuery(adminOrderQuerySchema),
    controller.listOrders,
  );

  // API 2: Order detail inspection with sub-orders and audit history
  router.get(
    '/:id',
    apiLimiter,
    authenticate,
    staffOnlyGuard,
    authorize(PermissionCode.ORDER_READ),
    validateParams(adminOrderIdParamSchema),
    controller.getOrderById,
  );

  // API 3: Administrative order cancellation (BR-013, FR-ADM-004)
  router.post(
    '/:id/cancel',
    apiLimiter,
    authenticate,
    staffOnlyGuard,
    authorize(PermissionCode.ORDER_CANCEL),
    validateParams(adminOrderIdParamSchema),
    validateBody(adminCancelOrderSchema),
    controller.cancelOrder,
  );

  // API 4: Sub-order partner reassignment workbench (FR-ADM-004)
  router.patch(
    '/fulfilment-units/:fulfilmentUnitId/reassign',
    apiLimiter,
    authenticate,
    staffOnlyGuard,
    authorize(PermissionCode.ORDER_REASSIGN),
    validateParams(adminFulfilmentUnitIdParamSchema),
    validateBody(adminReassignPartnerSchema),
    controller.reassignPartner,
  );

  // API 5: Fulfilment status update override (FR-FUL-002, BR-013)
  router.patch(
    '/fulfilment-units/:fulfilmentUnitId/status',
    apiLimiter,
    authenticate,
    staffOnlyGuard,
    authorize(PermissionCode.FULFILMENT_UPDATE),
    validateParams(adminFulfilmentUnitIdParamSchema),
    validateBody(adminUpdateFulfilmentStatusSchema),
    controller.updateFulfilmentStatus,
  );

  return router;
}

export const adminOrderRouter: Router = createAdminOrderRouter();
