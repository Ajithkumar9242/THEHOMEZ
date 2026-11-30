import { Button, Input, Select, Space } from 'antd';
import { ClearOutlined, SearchOutlined } from '@ant-design/icons';
import { ParentOrderStatus, PaymentStatus } from '@thehomez/shared-types';

interface OrderDirectoryFiltersProps {
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  onSearchSubmit: (value: string) => void;
  orderStatus?: ParentOrderStatus;
  onOrderStatusChange: (status?: ParentOrderStatus) => void;
  paymentStatus?: PaymentStatus;
  onPaymentStatusChange: (status?: PaymentStatus) => void;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
  loading?: boolean;
}

const orderStatusOptions = [
  { value: 'ALL', label: 'All Order Statuses' },
  { value: ParentOrderStatus.CONFIRMED, label: 'Confirmed' },
  { value: ParentOrderStatus.PARTIALLY_FULFILLED, label: 'Partially Fulfilled' },
  { value: ParentOrderStatus.FULFILLED, label: 'Fulfilled' },
  { value: ParentOrderStatus.CANCELLED, label: 'Cancelled' },
  { value: ParentOrderStatus.DRAFT, label: 'Draft' },
  { value: ParentOrderStatus.FAILED, label: 'Failed' },
];

const paymentStatusOptions = [
  { value: 'ALL', label: 'All Payment Statuses' },
  { value: PaymentStatus.PAID, label: 'Paid' },
  { value: PaymentStatus.PENDING, label: 'Payment Pending' },
  { value: PaymentStatus.AUTHORIZED, label: 'Authorized' },
  { value: PaymentStatus.REFUND_PENDING, label: 'Refund Pending' },
  { value: PaymentStatus.REFUNDED, label: 'Refunded' },
  { value: PaymentStatus.FAILED, label: 'Payment Failed' },
];

export function OrderDirectoryFilters({
  searchInput,
  onSearchInputChange,
  onSearchSubmit,
  orderStatus,
  onOrderStatusChange,
  paymentStatus,
  onPaymentStatusChange,
  onClearFilters,
  hasActiveFilters,
  loading = false,
}: OrderDirectoryFiltersProps) {
  return (
    <div className="order-filters" role="search" aria-label="Order search and filters">
      <Space wrap size="middle" style={{ width: '100%' }}>
        <Input
          className="order-search-input"
          data-testid="order-search-input"
          placeholder="Search by order #, customer phone or email..."
          prefix={<SearchOutlined />}
          allowClear
          maxLength={100}
          value={searchInput}
          onChange={(e) => onSearchInputChange(e.target.value)}
          onPressEnter={() => onSearchSubmit(searchInput)}
          disabled={loading}
          aria-label="Search orders"
          style={{ width: 340 }}
        />

        <Select
          className="order-status-filter"
          data-testid="order-status-filter"
          value={orderStatus || 'ALL'}
          onChange={(val) => onOrderStatusChange(val === 'ALL' ? undefined : (val as ParentOrderStatus))}
          options={orderStatusOptions}
          disabled={loading}
          aria-label="Filter by order status"
          style={{ width: 190 }}
        />

        <Select
          className="payment-status-filter"
          data-testid="payment-status-filter"
          value={paymentStatus || 'ALL'}
          onChange={(val) => onPaymentStatusChange(val === 'ALL' ? undefined : (val as PaymentStatus))}
          options={paymentStatusOptions}
          disabled={loading}
          aria-label="Filter by payment status"
          style={{ width: 190 }}
        />

        <Button
          icon={<ClearOutlined />}
          onClick={onClearFilters}
          disabled={!hasActiveFilters || loading}
          aria-label="Clear all filters"
        >
          Clear Filters
        </Button>
      </Space>
    </div>
  );
}
