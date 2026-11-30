import { Tag } from 'antd';
import { ParentOrderStatus } from '@thehomez/shared-types';

interface OrderStatusBadgeProps {
  status: ParentOrderStatus;
}

const statusConfig: Record<ParentOrderStatus, { color: string; label: string }> = {
  [ParentOrderStatus.DRAFT]: { color: 'default', label: 'Draft' },
  [ParentOrderStatus.AWAITING_PAYMENT]: { color: 'gold', label: 'Awaiting Payment' },
  [ParentOrderStatus.CONFIRMED]: { color: 'blue', label: 'Confirmed' },
  [ParentOrderStatus.PARTIALLY_FULFILLED]: { color: 'orange', label: 'Partially Fulfilled' },
  [ParentOrderStatus.FULFILLED]: { color: 'green', label: 'Fulfilled' },
  [ParentOrderStatus.CANCELLED]: { color: 'red', label: 'Cancelled' },
  [ParentOrderStatus.FAILED]: { color: 'magenta', label: 'Failed' },
};

export function OrderStatusBadge({ status }: OrderStatusBadgeProps) {
  const config = statusConfig[status] || { color: 'default', label: status };
  return (
    <Tag color={config.color} data-testid={`order-status-${status.toLowerCase()}`}>
      {config.label}
    </Tag>
  );
}
