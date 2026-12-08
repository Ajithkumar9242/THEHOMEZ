import type { Request, Response, NextFunction } from 'express';
import {
  CUSTOMER_ORDER_ERROR_CODES,
  type CustomerOrderListQueryInput,
  type CustomerOrderNumberParamInput,
  type IApiResponse,
  type ICustomerOrderDetailDto,
  type ICustomerOrderListResponseDto,
} from '@thehomez/shared-types';
import {
  CustomerOrderError,
  type CustomerOrderService,
  customerOrderService,
} from '../services/customer-order/index.js';

export class CustomerOrderController {
  constructor(private readonly service: CustomerOrderService = customerOrderService) {
    this.listOrders = this.listOrders.bind(this);
    this.getOrderDetail = this.getOrderDetail.bind(this);
  }

  private resolveCustomerUserId(req: Request): string {
    const userId = req.customerFilter?.userId;
    if (!userId) {
      throw new CustomerOrderError(
        'Authenticated customer identity is required',
        CUSTOMER_ORDER_ERROR_CODES.CUSTOMER_IDENTITY_REQUIRED,
        403,
      );
    }
    return userId;
  }

  private forwardError(req: Request, next: NextFunction, err: unknown): void {
    if (err instanceof CustomerOrderError) {
      next(err);
      return;
    }

    req.log?.error(
      {
        errName: err instanceof Error ? err.name : 'UnknownError',
        errCode:
          typeof err === 'object' && err !== null && 'code' in err
            ? (err as { code?: unknown }).code
            : undefined,
      },
      'Customer order read operation failed due to an unexpected error',
    );

    next(
      new CustomerOrderError(
        'Unable to retrieve order information at this time',
        'INTERNAL_SERVER_ERROR',
        500,
      ),
    );
  }

  public async listOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = this.resolveCustomerUserId(req);
      const query = req.query as unknown as CustomerOrderListQueryInput;
      const result = await this.service.listOrders(userId, query);
      const response: IApiResponse<ICustomerOrderListResponseDto> = {
        success: true,
        data: result,
      };
      res.status(200).json(response);
    } catch (err: unknown) {
      this.forwardError(req, next, err);
    }
  }

  public async getOrderDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = this.resolveCustomerUserId(req);
      const { orderNumber } = req.params as unknown as CustomerOrderNumberParamInput;
      const order = await this.service.getOrderDetail(userId, orderNumber);
      const response: IApiResponse<ICustomerOrderDetailDto> = {
        success: true,
        data: order,
      };
      res.status(200).json(response);
    } catch (err: unknown) {
      this.forwardError(req, next, err);
    }
  }
}
