import express, { type Application } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { getConfig } from './config/env.js';
import { correlationIdMiddleware } from './middleware/correlation-id.js';
import { requestLoggerMiddleware } from './middleware/request-logger.js';
import { notFoundHandler, errorHandlerMiddleware } from './middleware/error-handler.js';
import { healthRouter } from './routes/health.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { serviceAreaRouter } from './routes/service-area.routes.js';
import { partnerRouter } from './routes/partner.routes.js';
import { categoryRouter } from './routes/category.routes.js';
import { productRouter } from './routes/product.routes.js';
import { unitRouter } from './routes/unit.routes.js';
import { pricingRouter } from './routes/pricing.routes.js';
import {
  partnerAvailabilityRouter,
  adminPartnerAvailabilityRouter,
} from './routes/partner-availability.routes.js';
import { storefrontRouter } from './routes/storefront.routes.js';
import { createCustomerAddressRouter } from './routes/customer-address.routes.js';
import { createCustomerProfileRouter } from './routes/customer-profile.routes.js';
import { createCustomerOrderRouter } from './routes/customer-order.routes.js';
import { createCartRouter } from './routes/cart.routes.js';
import { createCheckoutRouter } from './routes/checkout.routes.js';
import { createAdminCustomerRouter } from './routes/admin-customer.routes.js';
import { createAdminPartnerRouter } from './routes/admin-partner.routes.js';
import { createAdminPartnerApplicationRouter } from './routes/admin-partner-application.routes.js';
import { createAdminDashboardRouter } from './routes/admin-dashboard.routes.js';
import { uploadRouter } from './routes/upload.routes.js';
import { adminStorageRouter } from './routes/admin-storage.routes.js';
import { createAdminOrderRouter } from './routes/admin-order.routes.js';
import { createAdminSettingsRouter } from './routes/admin-settings.routes.js';
import { createAdminNotificationsRouter } from './routes/admin-notifications.routes.js';
import { createAdminReportsRouter } from './routes/admin-reports.routes.js';

/**
 * Creates and configures the Express application.
 */
export function createApp(): Application {
  const config = getConfig();
  const app: Application = express();

  // Proxy-aware IP handling based on deployment topology
  if (config.trustProxy !== false) {
    app.set('trust proxy', config.trustProxy);
  }

  // Basic security headers
  app.use(helmet());

  // Cross-Origin Resource Sharing with credentials and custom session headers
  app.use(
    cors({
      origin: config.corsOrigins.length > 0 ? config.corsOrigins : false,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Correlation-Id',
        'X-Request-Id',
        'X-Cart-Session-Token',
        'Idempotency-Key',
        'X-Auth-Transport',
        'X-Client-Type',
        'X-Requested-With',
      ],
      exposedHeaders: ['X-Correlation-Id'],
    }),
  );

  // Cookie parser middleware for HTTP-only refresh tokens
  app.use(cookieParser());

  // Body parsers with defensive size limits
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // Request correlation tracking and logging
  app.use(correlationIdMiddleware);
  app.use(requestLoggerMiddleware);

  // Health and readiness endpoints
  app.use(`${config.apiPrefix}/health`, healthRouter);

  // Authentication & Identity endpoints
  app.use(`${config.apiPrefix}/auth`, createAuthRouter());

  // Service Area & Geography endpoints
  app.use(`${config.apiPrefix}/service-areas`, serviceAreaRouter);

  // Partner endpoints
  app.use(`${config.apiPrefix}/partners`, partnerRouter);

  // Product Taxonomy: Categories and Subcategories
  app.use(`${config.apiPrefix}/categories`, categoryRouter);

  // Master Product Catalogue & Variants
  app.use(`${config.apiPrefix}/products`, productRouter);

  // Construction Units of Measure Master & Governance
  app.use(`${config.apiPrefix}/units`, unitRouter);

  // Authoritative Catalogue Pricing & Calculation Engine
  app.use(`${config.apiPrefix}/pricing`, pricingRouter);

  // Partner Product Availability management & Storefront Resolution
  app.use(`${config.apiPrefix}/partner/availability`, partnerAvailabilityRouter);
  app.use(`${config.apiPrefix}/admin/partners`, adminPartnerAvailabilityRouter);
  app.use(`${config.apiPrefix}/admin/partners`, createAdminPartnerRouter());
  app.use(`${config.apiPrefix}/admin/partner-applications`, createAdminPartnerApplicationRouter());
  app.use(`${config.apiPrefix}/admin/customers`, createAdminCustomerRouter());
  app.use(`${config.apiPrefix}/admin/dashboard`, createAdminDashboardRouter());
  app.use(`${config.apiPrefix}/admin/uploads`, uploadRouter);
  app.use(`${config.apiPrefix}/admin/storage`, adminStorageRouter);
  app.use(`${config.apiPrefix}/admin/orders`, createAdminOrderRouter());
  app.use(`${config.apiPrefix}/admin/settings`, createAdminSettingsRouter());
  app.use(`${config.apiPrefix}/admin/notifications`, createAdminNotificationsRouter());
  app.use(`${config.apiPrefix}/admin/reports`, createAdminReportsRouter());

  // Consumer Storefront Discovery & Browsing
  app.use(`${config.apiPrefix}/storefront`, storefrontRouter);

  // Customer Delivery Site Address Book, Profile & Order History
  app.use(`${config.apiPrefix}/customer/addresses`, createCustomerAddressRouter());
  app.use(`${config.apiPrefix}/customer/profile`, createCustomerProfileRouter());
  app.use(`${config.apiPrefix}/customer/orders`, createCustomerOrderRouter());

  // Customer Shopping Cart (Milestone 5B.2)
  app.use(`${config.apiPrefix}/cart`, createCartRouter());
  app.use(`${config.apiPrefix}/checkout`, createCheckoutRouter());

  // Unmatched route handler (404)
  app.use(notFoundHandler);

  // Central error handling middleware
  app.use(errorHandlerMiddleware);

  return app;
}
