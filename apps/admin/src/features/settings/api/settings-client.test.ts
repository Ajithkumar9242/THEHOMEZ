import { afterEach, describe, expect, it, vi } from 'vitest';
import { settingsClient } from './settings-client.js';

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('settingsClient', () => {
  it('fetches platform settings overview', async () => {
    const overview = {
      runtime: {
        environment: 'development',
        schedulingTimezone: 'Asia/Kolkata',
        maxQuantityPrecision: 3,
        otpProvider: 'mock',
        storageProvider: 'local',
        rateLimitWindowMs: 900000,
        rateLimitMaxRequests: 100,
      },
      pendingDecisions: [],
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(overview)));
    const result = await settingsClient.getOverview();
    expect(result).toEqual(overview);
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/admin/settings/overview',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('serializes audit log filter parameters cleanly', async () => {
    const listResult = { items: [], total: 0, page: 2, limit: 25, totalPages: 1 };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(listResult)));
    const result = await settingsClient.listAuditLogs({
      page: 2,
      limit: 25,
      entityType: 'PRODUCT',
      actorType: 'SYSTEM',
      action: 'PRODUCT_SCHEDULED_PUBLICATION_COMPLETED',
      search: 'cement',
    });
    expect(result).toEqual(listResult);
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/admin/settings/audit-logs?page=2&limit=25&action=PRODUCT_SCHEDULED_PUBLICATION_COMPLETED&entityType=PRODUCT&actorType=SYSTEM&search=cement',
      expect.objectContaining({ credentials: 'include' }),
    );
  });
});
