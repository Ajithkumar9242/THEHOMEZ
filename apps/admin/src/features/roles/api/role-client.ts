import type { IRole } from '@thehomez/shared-types';
import { apiRequest } from '../../../services/api-client.js';

export type IRoleCatalogueItem = Pick<
  IRole,
  'code' | 'name' | 'description' | 'userType' | 'isSystemManaged' | 'permissions'
>;

interface RoleCatalogueResponse {
  roles: IRoleCatalogueItem[];
}

export const roleClient = {
  async list(signal?: AbortSignal): Promise<IRoleCatalogueItem[]> {
    const response = await apiRequest<RoleCatalogueResponse>('/auth/roles', { signal });
    return response.roles;
  },
};
