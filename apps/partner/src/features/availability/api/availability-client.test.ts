import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAccessToken } from '../../../services/api-client.ts';
import { availabilityApi } from './availability-client.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('availabilityApi', () => {
  beforeEach(() => {
    clearAccessToken();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearAccessToken();
  });

  it('lists availability with search, category, serviceArea, and status filters', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: [],
        pagination: {
          page: 2,
          limit: 10,
          totalItems: 0,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: true,
        },
      }),
    );

    await availabilityApi.list({
      page: 2,
      limit: 10,
      search: 'cement',
      categoryId: '507f1f77bcf86cd799439011',
      serviceAreaId: '507f1f77bcf86cd799439022',
      isAvailable: true,
    });

    const url = String(fetchSpy.mock.calls[0]?.[0]);
    expect(url).toContain('/api/v1/partner/availability?');
    expect(url).toContain('page=2');
    expect(url).toContain('limit=10');
    expect(url).toContain('search=cement');
    expect(url).toContain('categoryId=507f1f77bcf86cd799439011');
    expect(url).toContain('serviceAreaId=507f1f77bcf86cd799439022');
    expect(url).toContain('isAvailable=true');
  });

  it('fetches total, available, and unavailable summary counts', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: [],
          pagination: { page: 1, limit: 1, totalItems: 12, totalPages: 12, hasNextPage: true, hasPrevPage: false },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: [],
          pagination: { page: 1, limit: 1, totalItems: 9, totalPages: 9, hasNextPage: true, hasPrevPage: false },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: [],
          pagination: { page: 1, limit: 1, totalItems: 3, totalPages: 3, hasNextPage: true, hasPrevPage: false },
        }),
      );

    const counts = await availabilityApi.getCounts();
    expect(counts).toEqual({ total: 12, available: 9, unavailable: 3 });
  });

  it('calls PUT, PATCH, POST batch, and GET history endpoints', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { id: 'a1' } }, 201))
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { id: 'a1', isAvailable: false } }))
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { updatedCount: 1, updatedIds: ['a1'] } }))
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: [],
          pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 1, hasNextPage: false, hasPrevPage: false },
        }),
      );

    await availabilityApi.setAvailability({
      productId: '507f1f77bcf86cd799439011',
      serviceAreaId: '507f1f77bcf86cd799439022',
      isAvailable: true,
      minLeadTimeHours: 4,
    });
    expect(fetchSpy.mock.calls[0]?.[1]?.method).toBe('PUT');

    await availabilityApi.toggleAvailability('a1', { isAvailable: false, version: 0 });
    expect(fetchSpy.mock.calls[1]?.[1]?.method).toBe('PATCH');

    await availabilityApi.batchUpdate({
      items: [{ id: 'a1', isAvailable: true, version: 1 }],
    });
    expect(fetchSpy.mock.calls[2]?.[1]?.method).toBe('POST');

    await availabilityApi.getHistory('a1');
    expect(String(fetchSpy.mock.calls[3]?.[0])).toContain('/partner/availability/a1/history');
  });
});
