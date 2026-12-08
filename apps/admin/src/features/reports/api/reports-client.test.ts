import { describe, it, expect, vi, beforeEach } from 'vitest';
import { reportsClient } from './reports-client.js';

describe('reportsClient', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('serializes report filters cleanly in getOverview', async () => {
    const mockPayload = {
      generatedAt: '2026-06-01T10:00:00.000Z',
      timezone: 'Asia/Kolkata',
      appliedFilters: {
        dateRange: '7d',
        startDate: '2026-05-25T18:30:00.000Z',
        endDate: '2026-06-01T18:29:59.999Z',
        serviceAreaId: '507f1f77bcf86cd799439011',
        customerSegment: 'B2B',
        partnerId: null,
      },
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ success: true, data: mockPayload }),
    } as Response);

    const res = await reportsClient.getOverview({
      dateRange: '7d',
      serviceAreaId: ' 507f1f77bcf86cd799439011 ',
      customerSegment: 'B2B',
    });

    expect(res).toEqual(mockPayload);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/admin/reports/overview?dateRange=7d&serviceAreaId=507f1f77bcf86cd799439011&customerSegment=B2B',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('downloads CSV text and throws on non-OK response', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      text: async () => '"Timezone","Asia/Kolkata"',
    } as Response);

    const csv = await reportsClient.downloadCsv({ dateRange: '30d' });
    expect(csv).toContain('Asia/Kolkata');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/admin/reports/export?dateRange=30d',
      expect.objectContaining({
        credentials: 'include',
        headers: expect.any(Headers),
      }),
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 403,
    } as Response);

    await expect(reportsClient.downloadCsv({ dateRange: '30d' })).rejects.toThrow(
      'Export failed with status 403',
    );
  });
});
