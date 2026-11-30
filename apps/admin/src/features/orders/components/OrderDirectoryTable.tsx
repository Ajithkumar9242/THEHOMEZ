import { Button, Empty, Space, Table, Typography } from 'antd';
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table';
import type { SorterResult } from 'antd/es/table/interface';
import { useNavigate } from 'react-router-dom';
import {
  formatPaiseToINR,
  type IAdminOrderListItemDto,
} from '@thehomez/shared-types';
import { OrderStatusBadge } from './OrderStatusBadge.js';
import { PaymentStatusBadge } from './PaymentStatusBadge.js';
import type { OrderSortDirection, OrderSortField } from '../hooks/useOrderDirectory.js';

interface OrderDirectoryTableProps {
  items: IAdminOrderListItemDto[];
  loading: boolean;
  page: number;
  limit: number;
  total: number;
  sortBy: OrderSortField;
  sortOrder: OrderSortDirection;
  onPaginationChange: (page: number, limit: number) => void;
  onSortChange: (field: OrderSortField, direction: OrderSortDirection) => void;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
}

const PAGE_SIZE_OPTIONS = ['10', '20', '50', '100'];

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

export function OrderDirectoryTable({
  items,
  loading,
  page,
  limit,
  total,
  sortBy,
  sortOrder,
  onPaginationChange,
  onSortChange,
  onClearFilters,
  hasActiveFilters,
}: OrderDirectoryTableProps) {
  const navigate = useNavigate();

  const handleTableChange = (
    _pagination: TablePaginationConfig,
    _filters: Record<string, unknown>,
    sorter: SorterResult<IAdminOrderListItemDto> | SorterResult<IAdminOrderListItemDto>[],
  ) => {
    const singleSorter = Array.isArray(sorter) ? sorter[0] : sorter;
    if (singleSorter && singleSorter.order) {
      const field = (singleSorter.columnKey || singleSorter.field) as OrderSortField;
      const direction: OrderSortDirection = singleSorter.order === 'ascend' ? 'asc' : 'desc';
      onSortChange(field, direction);
    } else {
      onSortChange('createdAt', 'desc');
    }
  };

  const columns: ColumnsType<IAdminOrderListItemDto> = [
    {
      title: 'Order Number',
      key: 'orderNumber',
      width: 170,
      sorter: true,
      sortOrder: sortBy === 'orderNumber' ? (sortOrder === 'asc' ? 'ascend' : 'descend') : null,
      render: (_, record) => (
        <div>
          <Typography.Link
            href={`/orders/${encodeURIComponent(record.id)}`}
            onClick={(e) => {
              e.preventDefault();
              navigate(`/orders/${encodeURIComponent(record.id)}`);
            }}
            style={{ fontWeight: 600, fontFamily: 'monospace' }}
            aria-label={`View order ${record.orderNumber}`}
          >
            {record.orderNumber}
          </Typography.Link>
        </div>
      ),
    },
    {
      title: 'Customer',
      key: 'customer',
      width: 200,
      render: (_, record) => (
        <div>
          <Typography.Text style={{ display: 'block', fontWeight: 500 }}>
            {record.customerName || record.customerPhone}
          </Typography.Text>
          {record.customerPhone && (
            <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
              {record.customerPhone}
            </Typography.Text>
          )}
          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
            Segment: {record.customerSegment}
          </Typography.Text>
        </div>
      ),
    },
    {
      title: 'Service Area',
      dataIndex: 'serviceAreaName',
      key: 'serviceAreaName',
      width: 140,
      render: (val) => val || '—',
    },
    {
      title: 'Items / Units',
      key: 'itemsUnits',
      width: 130,
      render: (_, record) => (
        <Typography.Text>
          {record.itemCount} items ({record.fulfilmentUnitCount} {record.fulfilmentUnitCount === 1 ? 'unit' : 'units'})
        </Typography.Text>
      ),
    },
    {
      title: 'Grand Total',
      key: 'grandTotalPaise',
      width: 130,
      sorter: true,
      sortOrder: sortBy === 'grandTotalPaise' ? (sortOrder === 'asc' ? 'ascend' : 'descend') : null,
      render: (_, record) => (
        <Typography.Text style={{ fontWeight: 600 }}>
          {formatPaiseToINR(record.grandTotalPaise)}
        </Typography.Text>
      ),
    },
    {
      title: 'Order Status',
      dataIndex: 'orderStatus',
      key: 'orderStatus',
      width: 150,
      render: (status) => <OrderStatusBadge status={status} />,
    },
    {
      title: 'Payment Status',
      dataIndex: 'paymentStatus',
      key: 'paymentStatus',
      width: 150,
      render: (status) => <PaymentStatusBadge status={status} />,
    },
    {
      title: 'Created At',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 170,
      sorter: true,
      sortOrder: sortBy === 'createdAt' ? (sortOrder === 'asc' ? 'ascend' : 'descend') : null,
      render: (val) => formatDate(val),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 110,
      render: (_, record) => (
        <Button
          size="small"
          type="link"
          onClick={() => navigate(`/orders/${encodeURIComponent(record.id)}`)}
          aria-label={`View order ${record.orderNumber} details`}
        >
          View Details
        </Button>
      ),
    },
  ];

  return (
    <Table<IAdminOrderListItemDto>
      rowKey="id"
      columns={columns}
      dataSource={items}
      loading={loading}
      onChange={handleTableChange}
      scroll={{ x: 1200 }}
      pagination={{
        current: page,
        pageSize: limit,
        total,
        showSizeChanger: true,
        pageSizeOptions: PAGE_SIZE_OPTIONS,
        onChange: onPaginationChange,
        showTotal: (totalCount, range) => `${range[0]}-${range[1]} of ${totalCount} orders`,
      }}
      locale={{
        emptyText: (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              hasActiveFilters ? (
                <Space direction="vertical" size={4}>
                  <Typography.Text type="secondary">
                    No orders matched your active filter criteria.
                  </Typography.Text>
                  <Button type="link" size="small" onClick={onClearFilters}>
                    Clear all filters
                  </Button>
                </Space>
              ) : (
                'No orders recorded on the platform yet.'
              )
            }
          />
        ),
      }}
    />
  );
}
