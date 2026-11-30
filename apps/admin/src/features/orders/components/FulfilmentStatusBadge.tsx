import { Tag } from 'antd';
import { FulfilmentStatus } from '@thehomez/shared-types';

interface FulfilmentStatusBadgeProps {
  status: FulfilmentStatus;
}

const fulfilmentStatusConfig: Record<FulfilmentStatus, { color: string; label: string }> = {
  [FulfilmentStatus.PENDING_ASSIGNMENT]: { color: 'default', label: 'Pending Assignment' },
  [FulfilmentStatus.ASSIGNED]: { color: 'processing', label: 'Assigned' },
  [FulfilmentStatus.ACCEPTED]: { color: 'cyan', label: 'Accepted' },
  [FulfilmentStatus.REJECTED]: { color: 'error', label: 'Rejected' },
  [FulfilmentStatus.PREPARING]: { color: 'blue', label: 'Preparing' },
  [FulfilmentStatus.READY_FOR_DISPATCH]: { color: 'gold', label: 'Ready for Dispatch' },
  [FulfilmentStatus.DISPATCHED]: { color: 'geekblue', label: 'Dispatched' },
  [FulfilmentStatus.DELIVERED]: { color: 'green', label: 'Delivered' },
  [FulfilmentStatus.FAILED_DELIVERY]: { color: 'magenta', label: 'Failed Delivery' },
  [FulfilmentStatus.CANCELLED]: { color: 'red', label: 'Cancelled' },
  [FulfilmentStatus.RETURNED]: { color: 'purple', label: 'Returned' },
};

export function FulfilmentStatusBadge({ status }: FulfilmentStatusBadgeProps) {
  const config = fulfilmentStatusConfig[status] || { color: 'default', label: status };
  return (
    <Tag color={config.color} data-testid={`fulfilment-status-${status.toLowerCase()}`}>
      {config.label}
    </Tag>
  );
}
