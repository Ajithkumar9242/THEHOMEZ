import type { Request, Response, NextFunction } from 'express';
import {
  CUSTOMER_PROFILE_ERROR_CODES,
  type IApiResponse,
  type ICustomerProfileDto,
  type UpdateCustomerProfileInput,
} from '@thehomez/shared-types';
import {
  CustomerProfileError,
  type CustomerProfileService,
  customerProfileService,
} from '../services/customer-profile/index.js';

export class CustomerProfileController {
  constructor(private readonly service: CustomerProfileService = customerProfileService) {
    this.getProfile = this.getProfile.bind(this);
    this.updateProfile = this.updateProfile.bind(this);
  }

  private resolveCustomerUserId(req: Request): string {
    const userId = req.customerFilter?.userId;
    if (!userId) {
      throw new CustomerProfileError(
        'Authenticated customer identity is required',
        CUSTOMER_PROFILE_ERROR_CODES.CUSTOMER_IDENTITY_REQUIRED,
        403,
      );
    }
    return userId;
  }

  private forwardError(req: Request, next: NextFunction, err: unknown): void {
    if (err instanceof CustomerProfileError) {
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
      'Customer profile operation failed due to an unexpected error',
    );

    next(
      new CustomerProfileError(
        'Unable to process profile request at this time',
        'INTERNAL_SERVER_ERROR',
        500,
      ),
    );
  }

  public async getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = this.resolveCustomerUserId(req);
      const profile = await this.service.getProfile(userId);
      const response: IApiResponse<ICustomerProfileDto> = {
        success: true,
        data: profile,
      };
      res.status(200).json(response);
    } catch (err: unknown) {
      this.forwardError(req, next, err);
    }
  }

  public async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = this.resolveCustomerUserId(req);
      const payload = req.body as UpdateCustomerProfileInput;
      const profile = await this.service.updateProfile(userId, payload);
      const response: IApiResponse<ICustomerProfileDto> = {
        success: true,
        data: profile,
      };
      res.status(200).json(response);
    } catch (err: unknown) {
      this.forwardError(req, next, err);
    }
  }
}
