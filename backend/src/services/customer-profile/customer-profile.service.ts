import { Types } from 'mongoose';
import {
  CUSTOMER_PROFILE_ERROR_CODES,
  UserStatus,
  UserType,
  type ICustomerProfileDto,
  type UpdateCustomerProfileInput,
} from '@thehomez/shared-types';
import { UserModel, type IUserDocument } from '../../models/user.model.js';

export class CustomerProfileError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(message: string, code: string, statusCode = 400) {
    super(message);
    this.name = 'CustomerProfileError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function isDuplicateEmailError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const mongoErr = err as { code?: number; keyPattern?: Record<string, unknown>; message?: string };
  if (mongoErr.code !== 11000) return false;
  if (mongoErr.keyPattern && 'email' in mongoErr.keyPattern) return true;
  return typeof mongoErr.message === 'string' && mongoErr.message.includes('email');
}

function extractCustomerName(user: IUserDocument): string | null {
  const raw = user.metadata?.name;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractPreferredPincode(user: IUserDocument): string | null {
  const raw = user.metadata?.preferredPincode;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return /^\d{6}$/.test(trimmed) ? trimmed : null;
}

function toCustomerProfileDto(user: IUserDocument): ICustomerProfileDto {
  const roles = Array.isArray(user.roles) ? user.roles : [];
  const customerSegment = roles.includes('B2B_CUSTOMER') ? 'B2B' : 'B2C';

  return {
    name: extractCustomerName(user),
    phone: user.phone,
    email: user.email ?? null,
    preferredPincode: extractPreferredPincode(user),
    status: user.status,
    customerSegment,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export class CustomerProfileService {
  private parseUserId(userId: string): Types.ObjectId {
    if (!userId || !Types.ObjectId.isValid(userId)) {
      throw new CustomerProfileError(
        'Authenticated customer identity is invalid',
        CUSTOMER_PROFILE_ERROR_CODES.CUSTOMER_IDENTITY_REQUIRED,
        403,
      );
    }
    return new Types.ObjectId(userId);
  }

  public async getProfile(userId: string): Promise<ICustomerProfileDto> {
    const objectId = this.parseUserId(userId);
    const user = await UserModel.findOne({
      _id: objectId,
      userType: UserType.CUSTOMER,
    });

    if (!user) {
      throw new CustomerProfileError(
        'Customer profile not found',
        CUSTOMER_PROFILE_ERROR_CODES.USER_NOT_FOUND,
        404,
      );
    }

    return toCustomerProfileDto(user);
  }

  public async updateProfile(
    userId: string,
    input: UpdateCustomerProfileInput,
  ): Promise<ICustomerProfileDto> {
    const objectId = this.parseUserId(userId);

    const setFields: Record<string, unknown> = {};
    const unsetFields: Record<string, 1> = {};

    if (input.name !== undefined) {
      if (input.name === null) {
        unsetFields['metadata.name'] = 1;
      } else {
        setFields['metadata.name'] = input.name;
      }
    }

    if (input.email !== undefined) {
      if (input.email === null) {
        // Unset rather than setting null so MongoDB sparse unique index on email remains intact
        unsetFields.email = 1;
      } else {
        setFields.email = input.email;
      }
    }

    if (input.preferredPincode !== undefined) {
      if (input.preferredPincode === null) {
        unsetFields['metadata.preferredPincode'] = 1;
      } else {
        setFields['metadata.preferredPincode'] = input.preferredPincode;
      }
    }

    const updateQuery: Record<string, unknown> = {};
    if (Object.keys(setFields).length > 0) {
      updateQuery.$set = setFields;
    }
    if (Object.keys(unsetFields).length > 0) {
      updateQuery.$unset = unsetFields;
    }

    try {
      const updated = await UserModel.findOneAndUpdate(
        {
          _id: objectId,
          userType: UserType.CUSTOMER,
          status: UserStatus.ACTIVE,
        },
        updateQuery,
        {
          new: true,
          runValidators: true,
        },
      );

      if (!updated) {
        throw new CustomerProfileError(
          'Customer profile not found',
          CUSTOMER_PROFILE_ERROR_CODES.USER_NOT_FOUND,
          404,
        );
      }

      return toCustomerProfileDto(updated);
    } catch (err: unknown) {
      if (err instanceof CustomerProfileError) {
        throw err;
      }
      if (isDuplicateEmailError(err)) {
        throw new CustomerProfileError(
          'This email address is already associated with another account.',
          CUSTOMER_PROFILE_ERROR_CODES.EMAIL_ALREADY_IN_USE,
          409,
        );
      }
      throw err;
    }
  }
}

export const customerProfileService = new CustomerProfileService();
