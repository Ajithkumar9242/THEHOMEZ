import type { Request, Response, NextFunction } from 'express';
import type { IApiResponse, IUserPrincipal } from '@thehomez/shared-types';
import {
  adminOrderService,
  type AdminOrderService,
} from '../services/admin-order/admin-order.service.js';
import type {
  AdminOrderQuery,
  AdminCancelOrderInput,
  AdminReassignPartnerInput,
  AdminUpdateFulfilmentStatusInput,
} from '../routes/admin-order.schemas.js';

export class AdminOrderController {
  constructor(private readonly service: AdminOrderService = adminOrderService) {}

  /**
   * API 1: List orders with server-side pagination, search, and filtering
   * GET /api/v1/admin/orders
   */
  public listOrders = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.listOrders(req.query as unknown as AdminOrderQuery);
      const response: IApiResponse<typeof result> = {
        success: true,
        data: result,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  };

  /**
   * API 2: Order detail inspection with child sub-orders and audit history
   * GET /api/v1/admin/orders/:id
   */
  public getOrderById = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const id = String(req.params.id);
      const result = await this.service.getOrderById(id);
      const response: IApiResponse<typeof result> = {
        success: true,
        data: result,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  };

  /**
   * API 3: Administrative order cancellation (BR-013, FR-ADM-004)
   * POST /api/v1/admin/orders/:id/cancel
   */
  public cancelOrder = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const id = String(req.params.id);
      const { reason } = req.body as AdminCancelOrderInput;
      const principal = req.user as IUserPrincipal;
      const reqMeta = {
        ip: req.ip || req.socket.remoteAddress,
        userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
      };

      const result = await this.service.cancelOrder(id, principal, reason, reqMeta);
      const response: IApiResponse<typeof result> = {
        success: true,
        data: result,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  };

  /**
   * API 4: Sub-order partner reassignment workbench (FR-ADM-004)
   * PATCH /api/v1/admin/orders/fulfilment-units/:fulfilmentUnitId/reassign
   */
  public reassignPartner = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const fulfilmentUnitId = String(req.params.fulfilmentUnitId);
      const { newPartnerId, reason } = req.body as AdminReassignPartnerInput;
      const principal = req.user as IUserPrincipal;
      const reqMeta = {
        ip: req.ip || req.socket.remoteAddress,
        userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
      };

      const result = await this.service.reassignPartner(
        fulfilmentUnitId,
        newPartnerId,
        principal,
        reason,
        reqMeta,
      );
      const response: IApiResponse<typeof result> = {
        success: true,
        data: result,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  };

  /**
   * API 5: Fulfilment status update override (FR-FUL-002, BR-013)
   * PATCH /api/v1/admin/orders/fulfilment-units/:fulfilmentUnitId/status
   */
  public updateFulfilmentStatus = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const fulfilmentUnitId = String(req.params.fulfilmentUnitId);
      const { status, reason } = req.body as AdminUpdateFulfilmentStatusInput;
      const principal = req.user as IUserPrincipal;
      const reqMeta = {
        ip: req.ip || req.socket.remoteAddress,
        userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
      };

      const result = await this.service.updateFulfilmentStatus(
        fulfilmentUnitId,
        status,
        principal,
        reason,
        reqMeta,
      );
      const response: IApiResponse<typeof result> = {
        success: true,
        data: result,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  };
}

export const adminOrderController = new AdminOrderController();
