import type {
  IBatchPartnerAvailabilityRequestDto,
  IBatchPartnerAvailabilityResponseDto,
  ICategoryTreeItem,
  IPartnerAvailabilityHistoryDto,
  IPartnerAvailabilityQueryDto,
  IPartnerProductDto,
  IProduct,
  IProductVariant,
  IPartnerServiceAreaItem,
  ISetPartnerProductAvailabilityDto,
  ITogglePartnerAvailabilityDto,
} from '@thehomez/shared-types';
import {
  apiPaginatedRequest,
  apiRequest,
  type IPaginatedApiResponse,
} from '../../../services/api-client.ts';

export interface IAvailabilityCounts {
  total: number;
  available: number;
  unavailable: number;
}

export interface IPublicProductListResponse {
  items: IProduct[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface IPublicProductDetailResponse {
  product: IProduct;
  variants: IProductVariant[];
}

function buildQueryString(query: IPartnerAvailabilityQueryDto): string {
  const params = new URLSearchParams();
  if (query.page !== undefined) params.set('page', String(query.page));
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.serviceAreaId) params.set('serviceAreaId', query.serviceAreaId);
  if (query.productId) params.set('productId', query.productId);
  if (query.categoryId) params.set('categoryId', query.categoryId);
  if (query.isAvailable !== undefined) params.set('isAvailable', String(query.isAvailable));
  if (query.search && query.search.trim().length > 0) {
    params.set('search', query.search.trim());
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export const availabilityApi = {
  async list(
    query: IPartnerAvailabilityQueryDto = {},
    signal?: AbortSignal,
  ): Promise<IPaginatedApiResponse<IPartnerProductDto>> {
    const qs = buildQueryString(query);
    return apiPaginatedRequest<IPartnerProductDto>(`/partner/availability${qs}`, { signal });
  },

  async getCounts(signal?: AbortSignal): Promise<IAvailabilityCounts> {
    const [allRes, activeRes, inactiveRes] = await Promise.all([
      apiPaginatedRequest<IPartnerProductDto>('/partner/availability?page=1&limit=1', { signal }),
      apiPaginatedRequest<IPartnerProductDto>(
        '/partner/availability?page=1&limit=1&isAvailable=true',
        { signal },
      ),
      apiPaginatedRequest<IPartnerProductDto>(
        '/partner/availability?page=1&limit=1&isAvailable=false',
        { signal },
      ),
    ]);

    return {
      total: allRes.pagination.totalItems,
      available: activeRes.pagination.totalItems,
      unavailable: inactiveRes.pagination.totalItems,
    };
  },

  async getById(id: string, signal?: AbortSignal): Promise<IPartnerProductDto> {
    return apiRequest<IPartnerProductDto>(`/partner/availability/${encodeURIComponent(id)}`, {
      signal,
    });
  },

  async getHistory(
    id: string,
    page = 1,
    limit = 20,
    signal?: AbortSignal,
  ): Promise<IPaginatedApiResponse<IPartnerAvailabilityHistoryDto>> {
    return apiPaginatedRequest<IPartnerAvailabilityHistoryDto>(
      `/partner/availability/${encodeURIComponent(id)}/history?page=${page}&limit=${limit}`,
      { signal },
    );
  },

  async setAvailability(dto: ISetPartnerProductAvailabilityDto): Promise<IPartnerProductDto> {
    return apiRequest<IPartnerProductDto>('/partner/availability', {
      method: 'PUT',
      body: JSON.stringify(dto),
    });
  },

  async toggleAvailability(
    id: string,
    dto: ITogglePartnerAvailabilityDto,
  ): Promise<IPartnerProductDto> {
    return apiRequest<IPartnerProductDto>(`/partner/availability/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  },

  async batchUpdate(
    dto: IBatchPartnerAvailabilityRequestDto,
  ): Promise<IBatchPartnerAvailabilityResponseDto> {
    return apiRequest<IBatchPartnerAvailabilityResponseDto>('/partner/availability/batch', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  },

  async listPublicProducts(
    search?: string,
    signal?: AbortSignal,
  ): Promise<IPublicProductListResponse> {
    const params = new URLSearchParams({ page: '1', limit: '30' });
    if (search && search.trim().length > 0) {
      params.set('search', search.trim());
    }
    return apiRequest<IPublicProductListResponse>(`/products/public?${params.toString()}`, {
      signal,
    });
  },

  async getPublicProductBySlug(
    slug: string,
    signal?: AbortSignal,
  ): Promise<IPublicProductDetailResponse> {
    return apiRequest<IPublicProductDetailResponse>(
      `/products/public/${encodeURIComponent(slug)}`,
      { signal },
    );
  },

  async listCategories(signal?: AbortSignal): Promise<ICategoryTreeItem[]> {
    const res = await apiRequest<{ categories: ICategoryTreeItem[] }>('/categories', { signal });
    return res.categories || [];
  },

  async listPartnerServiceAreas(
    partnerId: string,
    signal?: AbortSignal,
  ): Promise<IPartnerServiceAreaItem[]> {
    return apiRequest<IPartnerServiceAreaItem[]>(
      `/partners/${encodeURIComponent(partnerId)}/service-areas`,
      {
        signal,
      },
    );
  },
};
