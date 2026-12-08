import type { Request, Response, NextFunction } from 'express';
import {
  MAX_ALLOWED_QUANTITY_PRECISION,
  PRODUCT_SCHEDULING_TIME_ZONE,
  type IApiResponse,
  type IAuditLogListResult,
  type IAuditLogQuery,
  type IPlatformSettingsOverview,
  type IPendingBusinessDecisionItem,
} from '@thehomez/shared-types';
import { getConfig } from '../config/env.js';
import { AuditLogService } from '../services/audit/audit-log.service.js';

const PENDING_PLATFORM_DECISIONS: IPendingBusinessDecisionItem[] = [
  {
    decisionId: 1,
    title: 'Brand Details & Launch Geography',
    status: 'PROPOSED',
    owner: 'Business Owner',
    blockedScope: 'Configurable base currency, phone prefix, and regional launch bounds',
  },
  {
    decisionId: 7,
    title: 'Delivery Charge Calculation & Combined ETA',
    status: 'TBD',
    owner: 'Finance & Product',
    blockedScope: 'Platform delivery fee rules and freight rate configuration',
  },
  {
    decisionId: 9,
    title: 'Tax / GST Treatment & Invoicing Model',
    status: 'TBD',
    owner: 'Finance & Tax Advisors',
    blockedScope: 'Platform GST slabs, invoice numbering series, and tax-mode configuration',
  },
  {
    decisionId: 10,
    title: 'Commission & Partner Ledger Rules',
    status: 'TBD',
    owner: 'Finance',
    blockedScope: 'Marketplace commission rates and category take-rate configuration',
  },
  {
    decisionId: 13,
    title: 'COD Confirmation & Field Reconciliation',
    status: 'TBD',
    owner: 'Finance & Operations',
    blockedScope: 'COD eligibility limits, thresholds, and payment method toggles',
  },
  {
    decisionId: 14,
    title: 'Payout Cadence, Holds & Payout Provider',
    status: 'TBD',
    owner: 'Finance',
    blockedScope: 'Partner settlement cadence and payout provider configuration',
  },
  {
    decisionId: 16,
    title: 'Admin Sub-Roles & Mandatory MFA',
    status: 'TBD',
    owner: 'Security & Operations',
    blockedScope: 'Global mandatory MFA enforcement policy for staff sub-roles',
  },
  {
    decisionId: 18,
    title: 'Notification Consent & Language Support',
    status: 'TBD',
    owner: 'Product & Operations',
    blockedScope: 'SMS DLT template IDs, notification templates, and multi-language settings',
  },
  {
    decisionId: 19,
    title: 'Data Retention & Deletion Policy',
    status: 'TBD',
    owner: 'Legal & Compliance',
    blockedScope: 'Automated archival retention windows and PII anonymization schedules',
  },
];

export class AdminSettingsController {
  public async getOverview(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const config = getConfig();
      const overview: IPlatformSettingsOverview = {
        runtime: {
          environment: config.nodeEnv,
          schedulingTimezone: PRODUCT_SCHEDULING_TIME_ZONE,
          maxQuantityPrecision: MAX_ALLOWED_QUANTITY_PRECISION,
          otpProvider: config.auth.otp.provider,
          storageProvider: config.cloudinary ? 'cloudinary' : 'local',
          rateLimitWindowMs: config.auth.rateLimit.windowMs,
          rateLimitMaxRequests: config.auth.rateLimit.maxRequests,
        },
        pendingDecisions: PENDING_PLATFORM_DECISIONS,
      };

      const response: IApiResponse<IPlatformSettingsOverview> = {
        success: true,
        data: overview,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  }

  public async getAuditLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuditLogService.queryAuditLogs(req.query as unknown as IAuditLogQuery);
      const response: IApiResponse<IAuditLogListResult> = {
        success: true,
        data: result,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  }
}

export const adminSettingsController = new AdminSettingsController();
