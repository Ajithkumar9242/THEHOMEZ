import { afterEach, describe, expect, it, vi } from 'vitest';
import { notificationsClient } from './notifications-client.js';

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('notificationsClient', () => {
  it('lists templates with channel and search filters', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    const result = await notificationsClient.listTemplates({ channel: 'SMS', search: 'ORDER' });
    expect(result).toEqual([]);
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/admin/notifications/templates?channel=SMS&search=ORDER',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('calls create, preview, channels, and logs endpoints', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(response({ id: 't1', code: 'ORD_SMS' }))
        .mockResolvedValueOnce(response({ renderedBody: 'Hello', missingVariables: [] }))
        .mockResolvedValueOnce(response([]))
        .mockResolvedValueOnce(response({ items: [], total: 0, page: 1, limit: 25, totalPages: 1 })),
    );

    await notificationsClient.createTemplate({
      code: 'ORD_SMS',
      eventCode: 'ORDER_PLACED',
      name: 'Order SMS',
      channel: 'SMS',
      body: 'Hello',
      variables: [],
    });
    await notificationsClient.previewTemplate({ body: 'Hello', variables: [], sampleValues: {} });
    await notificationsClient.getChannels();
    await notificationsClient.listLogs({ page: 1, channel: 'SMS' });

    expect(fetch).toHaveBeenNthCalledWith(
      1,
      '/api/v1/admin/notifications/templates',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      '/api/v1/admin/notifications/templates/preview',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(fetch).toHaveBeenNthCalledWith(
      3,
      '/api/v1/admin/notifications/channels',
      expect.objectContaining({ credentials: 'include' }),
    );
    expect(fetch).toHaveBeenNthCalledWith(
      4,
      '/api/v1/admin/notifications/logs?page=1&channel=SMS',
      expect.objectContaining({ credentials: 'include' }),
    );
  });
});
