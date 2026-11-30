import { Tag } from 'antd';
import { PaymentStatus } from '@thehomez/shared-types';

interface PaymentStatusBadgeProps {
  status: PaymentStatus;
}

const paymentStatusConfig: Record<PaymentStatus, { color: string; label: string }> = {
  [PaymentStatus.INITIATED]: { color: 'default', label: 'Initiated' },
  [PaymentStatus.PENDING]: { color: 'gold', label: 'Payment Pending' },
  [PaymentStatus.AUTHORIZED]: { color: 'cyan', label: 'Authorized' },
  [PaymentStatus.PAID]: { color: 'green', label: 'Paid' },
  [PaymentStatus.PARTIALLY_PAID]: { color: 'orange', label: 'Partially Paid' },
  [PaymentStatus.FAILED]: { color: 'red', label: 'Payment Failed' },
  [PaymentStatus.CANCELLED]: { color: 'red', label: 'Payment Cancelled' },
  [PaymentStatus.REFUND_PENDING]: { color: 'purple', label: 'Refund Pending' },
  [PaymentStatus.PARTIALLY_REFUNDED]: { color: 'geekblue', label: 'Partially Refunded' },
  [PaymentStatus.REFUNDED]: { color: 'magenta', label: 'Refunded' },
  [PaymentStatus.RECONCILIATION_REQUIRED]: { color: 'warning', label: 'Reconciliation Required' },
};

export function PaymentStatusBadge({ status }: PaymentStatusBadgeProps) {
  const config = paymentStatusConfig[status] || { color: 'default', label: status };
  return (
    <Tag color={config.color} data-testid={`payment-status-${status.toLowerCase()}`}>
      {config.label}
    </Tag>
  );
}
