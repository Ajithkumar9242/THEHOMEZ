import { Router } from 'express';
import { updateCustomerProfileSchema } from '@thehomez/shared-types';
import {
  authenticate,
  createApiRateLimiter,
  requireCustomerPrincipal,
  validateBody,
} from '../middleware/index.js';
import { CustomerProfileController } from '../controllers/customer-profile.controller.js';

/**
 * Customer Profile Router
 *
 * Base path: /api/v1/customer/profile
 *
 * Enforces:
 * 1. API rate limiting
 * 2. Bearer JWT authentication (authenticate)
 * 3. Active CUSTOMER principal & anti-spoofing (requireCustomerPrincipal -> req.customerFilter)
 * 4. Strict Zod schema validation (.strict() body)
 */
export function createCustomerProfileRouter(controller?: CustomerProfileController): Router {
  const router = Router();
  const profileController = controller || new CustomerProfileController();
  const apiLimiter = createApiRateLimiter();

  router.get(
    '/',
    apiLimiter,
    authenticate,
    requireCustomerPrincipal,
    profileController.getProfile,
  );

  router.patch(
    '/',
    apiLimiter,
    authenticate,
    requireCustomerPrincipal,
    validateBody(updateCustomerProfileSchema),
    profileController.updateProfile,
  );

  return router;
}
