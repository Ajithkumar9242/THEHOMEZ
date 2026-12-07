import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '../../../services/api-client.js';
import { roleClient } from './role-client.js';

vi.mock('../../../services/api-client.js', () => ({ apiRequest: vi.fn() }));

describe('roleClient', () => {
  afterEach(() => vi.clearAllMocks());

  it('loads role metadata from the existing role-discovery endpoint', async () => {
    const roles = [
      {
        code: 'OPS_MANAGER',
        name: 'Operations Manager',
        description: 'Operations access',
        userType: 'STAFF',
        isSystemManaged: false,
        permissions: ['order:read'],
      },
    ];
    vi.mocked(apiRequest).mockResolvedValueOnce({ roles });
    const signal = new AbortController().signal;

    await expect(roleClient.list(signal)).resolves.toEqual(roles);
    expect(apiRequest).toHaveBeenCalledWith('/auth/roles', { signal });
  });
});
