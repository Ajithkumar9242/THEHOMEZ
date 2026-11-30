import { Alert, Card, Skeleton, Space, Tag, Typography } from 'antd';
import { PermissionCode } from '@thehomez/shared-types';
import { useAuth } from '../../../providers/AuthProvider.js';
import { useOrderDirectory } from '../hooks/useOrderDirectory.js';
import { OrderDirectoryFilters } from '../components/OrderDirectoryFilters.js';
import { OrderDirectoryTable } from '../components/OrderDirectoryTable.js';
import { OrderError } from '../components/OrderError.js';

export function OrderDirectoryPage() {
  const { user } = useAuth();
  const canRead = user?.permissions.includes(PermissionCode.ORDER_READ) ?? false;

  const {
    searchInput,
    setSearchInput,
    applySearchImmediately,
    orderStatus,
    setOrderStatus,
    paymentStatus,
    setPaymentStatus,
    sortBy,
    sortOrder,
    setSorting,
    page,
    limit,
    setPagination,
    clearAllFilters,
    hasActiveFilters,
    items,
    total,
    totalPages,
    loading,
    error,
    retry,
  } = useOrderDirectory({ enabled: canRead });

  if (!canRead) {
    return (
      <Alert
        type="error"
        showIcon
        role="alert"
        message="ORDER_READ permission required"
        description="Your account does not have permission to view customer orders. The orders API was not requested."
      />
    );
  }

  return (
    <div className="order-page" data-testid="order-directory-page">
      <div className="catalogue-heading" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <Typography.Text className="eyebrow" style={{ textTransform: 'uppercase', fontSize: 11, color: '#64748b', fontWeight: 700 }}>
            COMMERCE & PLATFORM
          </Typography.Text>
          <Typography.Title level={1} style={{ margin: '4px 0' }}>
            Orders
          </Typography.Title>
          <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
            Inspect, manage, reassign, and track multi-partner fulfilment orders across service areas.
          </Typography.Paragraph>
        </div>
        <Space>
          <Tag>{total.toLocaleString()} orders</Tag>
        </Space>
      </div>

      <Card variant="borderless" className="catalogue-card">
        <OrderDirectoryFilters
          searchInput={searchInput}
          onSearchInputChange={setSearchInput}
          onSearchSubmit={applySearchImmediately}
          orderStatus={orderStatus}
          onOrderStatusChange={setOrderStatus}
          paymentStatus={paymentStatus}
          onPaymentStatusChange={setPaymentStatus}
          onClearFilters={clearAllFilters}
          hasActiveFilters={hasActiveFilters}
          loading={loading && items.length === 0}
        />

        <div aria-live="polite" aria-busy={loading} style={{ marginTop: 16 }}>
          {error ? (
            <OrderError error={error} retry={retry} />
          ) : loading && items.length === 0 ? (
            <Skeleton active paragraph={{ rows: 8 }} />
          ) : (
            <OrderDirectoryTable
              items={items}
              loading={loading}
              page={page}
              limit={limit}
              total={total}
              sortBy={sortBy}
              sortOrder={sortOrder}
              onPaginationChange={setPagination}
              onSortChange={setSorting}
              onClearFilters={clearAllFilters}
              hasActiveFilters={hasActiveFilters}
            />
          )}
        </div>

        {!loading && !error && items.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Page {page} of {totalPages}
            </Typography.Text>
          </div>
        )}
      </Card>
    </div>
  );
}
