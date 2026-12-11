import { useEffect, useState } from 'react';
import { Alert, Button, Drawer, Empty, Skeleton, Space, Tag, Timeline, Typography } from 'antd';
import type { IPartnerAvailabilityHistoryDto, IPartnerProductDto } from '@thehomez/shared-types';
import { ApiError } from '../../../services/api-client.ts';
import { availabilityApi } from '../api/availability-client.ts';

export interface AvailabilityHistoryDrawerProps {
  record: IPartnerProductDto | null;
  onClose: () => void;
}

export function AvailabilityHistoryDrawer({ record, onClose }: AvailabilityHistoryDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<IPartnerAvailabilityHistoryDto[]>([]);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!record) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    void availabilityApi
      .getHistory(record.id, 1, 50, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setItems(res.data || []);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof ApiError ? err.message : 'Unable to load availability audit history.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [record, retryCount]);

  return (
    <Drawer
      open={Boolean(record)}
      onClose={onClose}
      title={
        record
          ? `Availability History — ${record.product?.title || record.productId}`
          : 'Availability History'
      }
      width={440}
      destroyOnClose
    >
      {loading ? (
        <Skeleton active paragraph={{ rows: 5 }} />
      ) : error ? (
        <Alert
          type="error"
          showIcon
          message={error}
          action={
            <Button size="small" onClick={() => setRetryCount((c) => c + 1)}>
              Retry
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <Empty description="No state transitions recorded yet." />
      ) : (
        <Timeline
          items={items.map((entry) => ({
            color: entry.newState ? 'green' : 'red',
            children: (
              <Space direction="vertical" size={4} style={{ width: '100%' }}>
                <Space size={6} wrap>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {new Date(entry.createdAt).toLocaleString()}
                  </Typography.Text>
                </Space>
                <div>
                  {entry.previousState === null ? (
                    <Tag color="default">Initial</Tag>
                  ) : (
                    <Tag color={entry.previousState ? 'green' : 'red'}>
                      {entry.previousState ? 'In Stock' : 'Out of Stock'}
                    </Tag>
                  )}
                  <span style={{ marginInline: 4 }}>→</span>
                  <Tag color={entry.newState ? 'green' : 'red'}>
                    {entry.newState ? 'In Stock' : 'Out of Stock'}
                  </Tag>
                </div>
                {entry.reason ? (
                  <Typography.Text style={{ fontSize: 12 }}>
                    Reason: {entry.reason}
                  </Typography.Text>
                ) : null}
                <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                  Changed by {entry.changedBy}
                </Typography.Text>
              </Space>
            ),
          }))}
        />
      )}
    </Drawer>
  );
}
