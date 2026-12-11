import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAccessToken } from '../../../services/api-client.ts';
import { serviceAreasApi } from './service-areas-client.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('serviceAreasApi', () => {
  beforeEach(() => {
    clearAccessToken();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearAccessToken();
  });

  it('calls GET /api/v1/partners/:partnerId/service-areas with encoded partnerId', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: [
          {
            id: 'sa1',
            code: 'BLR-CENTRAL',
            name: 'Bengaluru Central',
            city: 'Bengaluru',
            state: 'Karnataka',
            pincodesCount: 12,
            isActive: true,
          },
        ],
      }),
    );

    const areas = await serviceAreasApi.listAssigned('507f1f77bcf86cd799439022');
    expect(areas).toHaveLength(1);
    expect(areas[0]?.code).toBe('BLR-CENTRAL');
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(
      '/api/v1/partners/507f1f77bcf86cd799439022/service-areas',
    );
  });
});
