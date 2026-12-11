import { z } from 'zod';
import type { UserStatus } from '../auth/user-status.js';
import type { ICustomerAddressDto } from './address.js';

/**
 * Summary DTO for customer records in administrative directory listings.
 * Strictly excludes passwordHash, tokens, OTP data, and internal credentials.
 */
export interface IAdminCustomerListItemDto {
  id: string;
  phone: string;
  email: string | null;
  status: UserStatus;
  roles: string[];
  customerSegment: 'B2B' | 'B2C';
  addressCount: number;
  defaultCity: string | null;
  defaultPincode: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Detailed DTO for customer profile inspection in administrative views.
 * Includes verified delivery site addresses, live serviceability, and safe metadata.
 */
export interface IAdminCustomerDetailDto {
  id: string;
  phone: string;
  email: string | null;
  status: UserStatus;
  roles: string[];
  customerSegment: 'B2B' | 'B2C';
  metadata: Record<string, unknown>;
  addresses: ICustomerAddressDto[];
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Paginated response wrapper for administrative customer directory queries.
 */
export interface IAdminCustomerListResponseDto {
  items: IAdminCustomerListItemDto[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

/**
 * Request payload for administrative customer account lifecycle status changes.
 */
export interface IUpdateCustomerStatusDto {
  status: 'ACTIVE' | 'SUSPENDED';
  reason: string;
}

/**
 * Request payload for administrative B2B wholesale contractor verification.
 */
export interface IUpdateCustomerB2bStatusDto {
  isB2B: boolean;
  companyName?: string;
  gstin?: string;
  reason: string;
}

/**
 * Query parameters supported by the administrative customer directory endpoint.
 */
export interface IAdminCustomerQueryDto {
  page?: number;
  limit?: number;
  search?: string;
  status?: UserStatus;
  segment?: 'B2B' | 'B2C';
  sortBy?: 'createdAt' | 'lastLoginAt' | 'phone';
  sortOrder?: 'asc' | 'desc';
}

export const CUSTOMER_PROFILE_ERROR_CODES = {
  CUSTOMER_IDENTITY_REQUIRED: 'CUSTOMER_IDENTITY_REQUIRED',
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  EMAIL_ALREADY_IN_USE: 'EMAIL_ALREADY_IN_USE',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
} as const;

/**
 * Customer-facing profile DTO returned by GET / PATCH /api/v1/customer/profile.
 * Strictly excludes internal database IDs, roles, permissions, tokens, and security fields.
 */
export interface ICustomerProfileDto {
  name: string | null;
  phone: string;
  email: string | null;
  status: UserStatus;
  customerSegment: 'B2B' | 'B2C';
  preferredPincode?: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IUpdateCustomerProfileDto {
  name?: string | null;
  email?: string | null;
  preferredPincode?: string | null;
}

const EMAIL_FORMAT_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PINCODE_FORMAT_REGEX = /^\d{6}$/;

export const updateCustomerProfileSchema = z
  .object({
    name: z
      .union([z.string(), z.null()])
      .optional()
      .transform((val) => {
        if (val === undefined || val === null) return val;
        const trimmed = val.trim();
        return trimmed.length === 0 ? null : trimmed;
      })
      .refine(
        (val) => val === undefined || val === null || (val.length >= 2 && val.length <= 80),
        'Name must be between 2 and 80 characters',
      ),
    email: z
      .union([z.string(), z.null()])
      .optional()
      .transform((val) => {
        if (val === undefined || val === null) return val;
        const trimmed = val.trim().toLowerCase();
        return trimmed.length === 0 ? null : trimmed;
      })
      .refine(
        (val) =>
          val === undefined ||
          val === null ||
          (val.length <= 254 && EMAIL_FORMAT_REGEX.test(val)),
        'Please enter a valid email address',
      ),
    preferredPincode: z
      .union([z.string(), z.null()])
      .optional()
      .transform((val) => {
        if (val === undefined || val === null) return val;
        const trimmed = val.trim();
        return trimmed.length === 0 ? null : trimmed;
      })
      .refine(
        (val) => val === undefined || val === null || PINCODE_FORMAT_REGEX.test(val),
        'PIN code must be a valid 6-digit Indian postal code',
      ),
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.email !== undefined ||
      data.preferredPincode !== undefined,
    'At least one profile field (name, email, or preferredPincode) must be provided',
  );

export type UpdateCustomerProfileInput = z.infer<typeof updateCustomerProfileSchema>;
