import { Router } from 'express';
import {
  customerOrderListQuerySchema,
  customerOrderNumberParamSchema,
} from '@thehomez/shared-types';
import {
  authenticate,
  createApiRateLimiter,
  requireCustomerPrincipal,
  validateParams,
  validateQuery,
} from '../middleware/index.js';
import { CustomerOrderController } from '../controllers/customer-order.controller.js';

/**
 * Customer Order History & Tracking Router (Read-Only)
 *
 * Base path: /api/v1/customer/orders
 *
 * Enforces:
 * 1. API rate limiting
 * 2. Bearer JWT authentication (authenticate)
 * 3. Active CUSTOMER principal & anti-spoofing (requireCustomerPrincipal -> req.customerFilter)
 * 4. Strict Zod query/param validation
 */
export function createCustomerOrderRouter(controller?: CustomerOrderController): Router {
  const router = Router();
  const orderController = controller || new CustomerOrderController();
  const apiLimiter = createApiRateLimiter();

  router.get(
    '/',
    apiLimiter,
    authenticate,
    requireCustomerPrincipal,
    validateQuery(customerOrderListQuerySchema),
    orderController.listOrders,
  );

  router.get(
    '/:orderNumber',
    apiLimiter,
    authenticate,
    requireCustomerPrincipal,
    validateParams(customerOrderNumberParamSchema),
    orderController.getOrderDetail,
  );

  return router;
}
