import type { Request, Response, NextFunction } from 'express';
import type { IApiResponse, IReportOverviewDto, PermissionCode } from '@thehomez/shared-types';
import { adminReportsService } from '../services/admin-reports/admin-reports.service.js';
import type { AdminReportsQueryInput } from '../routes/admin-reports.schemas.js';

export class AdminReportsController {
  public async getOverview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.user!;
      const data = await adminReportsService.getOverview(
        req.query as unknown as AdminReportsQueryInput,
        {
          userId: user.id,
          permissions: user.permissions as PermissionCode[],
          isSuperAdmin: user.roles.includes('SUPER_ADMIN'),
        },
      );
      const response: IApiResponse<IReportOverviewDto> = { success: true, data };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  }

  public async exportCsv(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = req.user!;
      const csv = await adminReportsService.exportOverviewCsv(
        req.query as unknown as AdminReportsQueryInput,
        {
          userId: user.id,
          permissions: user.permissions as PermissionCode[],
          isSuperAdmin: user.roles.includes('SUPER_ADMIN'),
        },
      );
      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="thehomez-report-${stamp}.csv"`);
      res.status(200).send(csv);
    } catch (err) {
      next(err);
    }
  }
}

export const adminReportsController = new AdminReportsController();
