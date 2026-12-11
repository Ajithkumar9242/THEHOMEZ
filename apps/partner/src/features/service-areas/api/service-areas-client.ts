import type { IPartnerServiceAreaItem } from '@thehomez/shared-types';
import { apiRequest } from '../../../services/api-client.ts';

export const serviceAreasApi = {
  async listAssigned(
    partnerId: string,
    signal?: AbortSignal,
  ): Promise<IPartnerServiceAreaItem[]> {
    return apiRequest<IPartnerServiceAreaItem[]>(
      `/partners/${encodeURIComponent(partnerId)}/service-areas`,
      { signal },
    );
  },
};
