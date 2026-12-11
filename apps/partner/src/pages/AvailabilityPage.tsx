import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Grid,
  Input,
  Pagination,
  Popconfirm,
  Row,
  Select,
  Skeleton,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  FiCheckCircle,
  FiClock,
  FiEdit2,
  FiPlus,
  FiRefreshCw,
  FiSearch,
  FiXCircle,
} from 'react-icons/fi';
import type {
  ICategoryTreeItem,
  IPartnerProductDto,
  IPartnerServiceAreaItem,
} from '@thehomez/shared-types';
import { useAuth } from '../providers/AuthProvider.tsx';
import { ApiError } from '../services/api-client.ts';
import {
  availabilityApi,
  type IAvailabilityCounts,
} from '../features/availability/api/availability-client.ts';
import { AvailabilityFormModal } from '../features/availability/components/AvailabilityFormModal.tsx';
import { AvailabilityHistoryDrawer } from '../features/availability/components/AvailabilityHistoryDrawer.tsx';

export function AvailabilityPage() {
  const { user } = useAuth();
  const screens = Grid.useBreakpoint();
  const isMobile = screens.md === false;
  const [msgApi, contextHolder] = message.useMessage();

  const [items, setItems] = useState<IPartnerProductDto[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [counts, setCounts] = useState<IAvailabilityCounts | null>(null);
  const [categories, setCategories] = useState<ICategoryTreeItem[]>([]);
  const [serviceAreas, setServiceAreas] = useState<IPartnerServiceAreaItem[]>([]);

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryId, setCategoryId] = useState<string | undefined>(undefined);
  const [serviceAreaId, setServiceAreaId] = useState<string | undefined>(undefined);
  const [statusFilter, setStatusFilter] = useState<'all' | 'true' | 'false'>('all');

  // Row mutations & modals
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [batchLoading, setBatchLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<IPartnerProductDto | null>(null);
  const [historyRecord, setHistoryRecord] = useState<IPartnerProductDto | null>(null);

  // Load filter metadata (categories & partner's assigned service areas)
  useEffect(() => {
    if (!user?.partnerId) return;
    const controller = new AbortController();

    void Promise.allSettled([
      availabilityApi.listCategories(controller.signal),
      availabilityApi.listPartnerServiceAreas(user.partnerId, controller.signal),
    ]).then(([catRes, saRes]) => {
      if (controller.signal.aborted) return;
      if (catRes.status === 'fulfilled') setCategories(catRes.value);
      if (saRes.status === 'fulfilled') setServiceAreas(saRes.value);
    });

    return () => controller.abort();
  }, [user?.partnerId]);

  // Load summary counts
  const refreshCounts = useCallback((signal?: AbortSignal) => {
    void availabilityApi
      .getCounts(signal)
      .then((res) => {
        if (!signal?.aborted) setCounts(res);
      })
      .catch(() => {
        // Summary counts are supplementary; main table handles error reporting
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    refreshCounts(controller.signal);
    return () => controller.abort();
  }, [refreshCounts, reloadTick]);

  // Load paginated availability list
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    void availabilityApi
      .list(
        {
          page,
          limit,
          search: searchQuery || undefined,
          categoryId,
          serviceAreaId,
          isAvailable:
            statusFilter === 'all' ? undefined : statusFilter === 'true',
        },
        controller.signal,
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setItems(res.data || []);
        setTotalItems(res.pagination?.totalItems ?? 0);
        setSelectedRowKeys([]);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load product availability records.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [page, limit, searchQuery, categoryId, serviceAreaId, statusFilter, reloadTick]);

  const categoryOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    for (const root of categories) {
      opts.push({ value: root.id, label: root.name });
      for (const sub of root.subcategories || []) {
        opts.push({ value: sub.id, label: `${root.name} › ${sub.name}` });
      }
    }
    return opts;
  }, [categories]);

  const handleSearch = (value: string) => {
    setPage(1);
    setSearchQuery(value.trim());
  };

  const handleClearFilters = () => {
    setSearchInput('');
    setSearchQuery('');
    setCategoryId(undefined);
    setServiceAreaId(undefined);
    setStatusFilter('all');
    setPage(1);
  };

  const handleToggle = async (record: IPartnerProductDto, nextAvailable: boolean) => {
    setTogglingId(record.id);
    try {
      const updated = await availabilityApi.toggleAvailability(record.id, {
        isAvailable: nextAvailable,
        version: record.version,
      });
      setItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      refreshCounts();
      void msgApi.success(
        `${record.product?.title || 'Product'} marked ${nextAvailable ? 'In Stock' : 'Out of Stock'}.`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        void msgApi.error(
          'This record was updated elsewhere (version conflict). Refreshing latest availability.',
        );
        setReloadTick((t) => t + 1);
      } else {
        void msgApi.error(
          err instanceof ApiError ? err.message : 'Failed to update availability status.',
        );
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleBatchToggle = async (nextAvailable: boolean) => {
    const selectedItems = items.filter((item) => selectedRowKeys.includes(item.id));
    if (selectedItems.length === 0) return;

    setBatchLoading(true);
    try {
      const res = await availabilityApi.batchUpdate({
        items: selectedItems.map((item) => ({
          id: item.id,
          isAvailable: nextAvailable,
          version: item.version,
        })),
      });
      void msgApi.success(
        `Updated ${res.updatedCount} item(s) to ${nextAvailable ? 'In Stock' : 'Out of Stock'}.`,
      );
      setSelectedRowKeys([]);
      setReloadTick((t) => t + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        void msgApi.error(
          'One or more selected items changed concurrently (version conflict). Refreshing latest availability.',
        );
      } else {
        void msgApi.error(
          err instanceof ApiError ? err.message : 'Batch availability update failed.',
        );
      }
      setReloadTick((t) => t + 1);
    } finally {
      setBatchLoading(false);
    }
  };

  const renderStatusToggle = (record: IPartnerProductDto) => {
    const isToggling = togglingId === record.id;
    if (record.isAvailable) {
      return (
        <Popconfirm
          title="Mark item out of stock?"
          description="Customers in this service area will no longer see this item as available from your yard."
          okText="Mark Out of Stock"
          cancelText="Cancel"
          onConfirm={() => void handleToggle(record, false)}
        >
          <Switch
            checked
            loading={isToggling}
            checkedChildren="In Stock"
            unCheckedChildren="Out of Stock"
            aria-label={`Toggle availability for ${record.product?.title || record.productId}`}
          />
        </Popconfirm>
      );
    }
    return (
      <Switch
        checked={false}
        loading={isToggling}
        checkedChildren="In Stock"
        unCheckedChildren="Out of Stock"
        onChange={(checked) => void handleToggle(record, checked)}
        aria-label={`Toggle availability for ${record.product?.title || record.productId}`}
      />
    );
  };

  const columns: ColumnsType<IPartnerProductDto> = [
    {
      title: 'Product',
      key: 'product',
      render: (_, record) => (
        <Space direction="vertical" size={2}>
          <Typography.Text strong>
            {record.product?.title || record.productId}
          </Typography.Text>
          <Space size={6} wrap>
            {record.product?.brand ? (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {record.product.brand}
              </Typography.Text>
            ) : null}
            {record.variant ? (
              <Tag style={{ marginInlineEnd: 0, fontSize: 11 }}>{record.variant.title}</Tag>
            ) : null}
          </Space>
        </Space>
      ),
    },
    {
      title: 'SKU',
      key: 'sku',
      render: (_, record) => {
        const masterSku = record.variant?.sku || record.product?.sku;
        return (
          <Space direction="vertical" size={2}>
            <Typography.Text code style={{ fontSize: 12 }}>
              {masterSku || '--'}
            </Typography.Text>
            {record.partnerCustomSku ? (
              <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                Custom: {record.partnerCustomSku}
              </Typography.Text>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: 'Service Area',
      key: 'serviceArea',
      render: (_, record) =>
        record.serviceArea ? (
          <Space direction="vertical" size={0}>
            <Typography.Text>{record.serviceArea.name}</Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
              {record.serviceArea.code} &middot; {record.serviceArea.city}
            </Typography.Text>
          </Space>
        ) : (
          <code>{record.serviceAreaId}</code>
        ),
    },
    {
      title: 'Availability',
      key: 'isAvailable',
      render: (_, record) => renderStatusToggle(record),
    },
    {
      title: 'Lead Time',
      dataIndex: 'minLeadTimeHours',
      key: 'minLeadTimeHours',
      render: (hours: number) => <span>{hours} hrs</span>,
    },
    {
      title: 'Last Updated',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      render: (iso: string) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {new Date(iso).toLocaleDateString()}
        </Typography.Text>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, record) => (
        <Space size={4}>
          <Button
            type="text"
            size="small"
            icon={<FiEdit2 size={14} aria-hidden="true" />}
            aria-label={`Edit ${record.product?.title || record.productId}`}
            onClick={() => {
              setEditingRecord(record);
              setModalOpen(true);
            }}
          >
            Edit
          </Button>
          <Button
            type="text"
            size="small"
            icon={<FiClock size={14} aria-hidden="true" />}
            aria-label={`View history for ${record.product?.title || record.productId}`}
            onClick={() => setHistoryRecord(record)}
          >
            History
          </Button>
        </Space>
      ),
    },
  ];

  const hasFilters =
    Boolean(searchQuery) ||
    Boolean(categoryId) ||
    Boolean(serviceAreaId) ||
    statusFilter !== 'all';

  return (
    <Space direction="vertical" size={20} style={{ width: '100%' }}>
      {contextHolder}

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>
            Product Availability
          </Typography.Title>
          <Typography.Text type="secondary">
            Manage in-stock status and delivery lead times for master catalogue SKUs in your
            assigned service areas.
          </Typography.Text>
        </div>

        <Space size={8}>
          <Button
            icon={<FiRefreshCw size={14} aria-hidden="true" />}
            onClick={() => setReloadTick((t) => t + 1)}
            aria-label="Refresh availability"
          >
            Refresh
          </Button>
          <Button
            type="primary"
            icon={<FiPlus size={15} aria-hidden="true" />}
            onClick={() => {
              setEditingRecord(null);
              setModalOpen(true);
            }}
          >
            Link Product
          </Button>
        </Space>
      </div>

      {/* Summary Counts */}
      <Row gutter={[16, 16]}>
        <Col xs={24} sm={8}>
          <Card className="partner-card" styles={{ body: { padding: 18 } }}>
            <Statistic
              title="Total Linked SKUs"
              value={counts?.total ?? '--'}
            />
          </Card>
        </Col>
        <Col xs={12} sm={8}>
          <Card className="partner-card" styles={{ body: { padding: 18 } }}>
            <Statistic
              title={
                <Space size={6}>
                  <FiCheckCircle size={14} color="#16a34a" aria-hidden="true" />
                  <span>In Stock</span>
                </Space>
              }
              value={counts?.available ?? '--'}
            />
          </Card>
        </Col>
        <Col xs={12} sm={8}>
          <Card className="partner-card" styles={{ body: { padding: 18 } }}>
            <Statistic
              title={
                <Space size={6}>
                  <FiXCircle size={14} color="#dc2626" aria-hidden="true" />
                  <span>Out of Stock</span>
                </Space>
              }
              value={counts?.unavailable ?? '--'}
            />
          </Card>
        </Col>
      </Row>

      {/* Filters */}
      <Card className="partner-card" styles={{ body: { padding: 16 } }}>
        <Row gutter={[12, 12]} align="middle">
          <Col xs={24} md={8}>
            <Input.Search
              allowClear
              placeholder="Search by product name, brand, or SKU"
              prefix={<FiSearch size={14} style={{ opacity: 0.5 }} aria-hidden="true" />}
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (e.target.value === '') handleSearch('');
              }}
              onSearch={handleSearch}
            />
          </Col>
          <Col xs={24} sm={8} md={5}>
            <Select
              allowClear
              placeholder="All Categories"
              style={{ width: '100%' }}
              value={categoryId}
              onChange={(val) => {
                setCategoryId(val);
                setPage(1);
              }}
              options={categoryOptions}
            />
          </Col>
          <Col xs={24} sm={8} md={5}>
            <Select
              allowClear
              placeholder="All Service Areas"
              style={{ width: '100%' }}
              value={serviceAreaId}
              onChange={(val) => {
                setServiceAreaId(val);
                setPage(1);
              }}
              options={serviceAreas.map((sa) => ({
                value: sa.id,
                label: `${sa.name} (${sa.code})`,
              }))}
            />
          </Col>
          <Col xs={24} sm={8} md={4}>
            <Select
              style={{ width: '100%' }}
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
              options={[
                { value: 'all', label: 'All Statuses' },
                { value: 'true', label: 'In Stock' },
                { value: 'false', label: 'Out of Stock' },
              ]}
            />
          </Col>
          {hasFilters ? (
            <Col xs={24} md={2}>
              <Button type="link" onClick={handleClearFilters} style={{ paddingInline: 0 }}>
                Clear
              </Button>
            </Col>
          ) : null}
        </Row>
      </Card>

      {/* Bulk Action Bar */}
      {selectedRowKeys.length > 0 ? (
        <Alert
          type="info"
          showIcon
          message={`${selectedRowKeys.length} item(s) selected`}
          action={
            <Space size={8}>
              <Button
                size="small"
                loading={batchLoading}
                onClick={() => void handleBatchToggle(true)}
              >
                Mark In Stock
              </Button>
              <Popconfirm
                title={`Mark ${selectedRowKeys.length} item(s) out of stock?`}
                okText="Confirm"
                cancelText="Cancel"
                onConfirm={() => void handleBatchToggle(false)}
              >
                <Button size="small" danger loading={batchLoading}>
                  Mark Out of Stock
                </Button>
              </Popconfirm>
            </Space>
          }
        />
      ) : null}

      {/* Error State */}
      {error ? (
        <Alert
          type="error"
          showIcon
          message="Unable to load availability"
          description={error}
          action={
            <Button size="small" onClick={() => setReloadTick((t) => t + 1)}>
              Retry
            </Button>
          }
        />
      ) : null}

      {/* Table / Responsive Mobile Cards */}
      <Card className="partner-card" styles={{ body: { padding: isMobile ? 12 : 0 } }}>
        {loading && items.length === 0 ? (
          <div style={{ padding: 24 }}>
            <Skeleton active paragraph={{ rows: 5 }} />
          </div>
        ) : items.length === 0 ? (
          <div style={{ padding: '40px 16px' }}>
            <Empty
              description={
                hasFilters
                  ? 'No availability records match your active filters.'
                  : 'No products linked to your service areas yet.'
              }
            >
              {hasFilters ? (
                <Button onClick={handleClearFilters}>Clear Filters</Button>
              ) : (
                <Button
                  type="primary"
                  onClick={() => {
                    setEditingRecord(null);
                    setModalOpen(true);
                  }}
                >
                  Link First Product
                </Button>
              )}
            </Empty>
          </div>
        ) : isMobile ? (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            {items.map((record) => {
              const masterSku = record.variant?.sku || record.product?.sku;
              return (
                <Card
                  key={record.id}
                  size="small"
                  style={{ borderRadius: 10 }}
                >
                  <Space direction="vertical" size={8} style={{ width: '100%' }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 8,
                      }}
                    >
                      <div>
                        <Typography.Text strong>
                          {record.product?.title || record.productId}
                        </Typography.Text>
                        {record.variant ? (
                          <div>
                            <Tag style={{ marginTop: 4 }}>{record.variant.title}</Tag>
                          </div>
                        ) : null}
                      </div>
                      {renderStatusToggle(record)}
                    </div>

                    <Space size={12} wrap>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        SKU: <code>{masterSku || '--'}</code>
                      </Typography.Text>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        Lead time: {record.minLeadTimeHours} hrs
                      </Typography.Text>
                    </Space>

                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      Area: {record.serviceArea?.name || record.serviceAreaId}
                    </Typography.Text>

                    <Space size={8}>
                      <Button
                        size="small"
                        icon={<FiEdit2 size={13} />}
                        onClick={() => {
                          setEditingRecord(record);
                          setModalOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        size="small"
                        icon={<FiClock size={13} />}
                        onClick={() => setHistoryRecord(record)}
                      >
                        History
                      </Button>
                    </Space>
                  </Space>
                </Card>
              );
            })}
            <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 8 }}>
              <Pagination
                size="small"
                current={page}
                pageSize={limit}
                total={totalItems}
                onChange={(nextPage, nextSize) => {
                  setPage(nextPage);
                  setLimit(nextSize);
                }}
              />
            </div>
          </Space>
        ) : (
          <Table<IPartnerProductDto>
            rowKey="id"
            loading={loading}
            columns={columns}
            dataSource={items}
            scroll={{ x: 'max-content' }}
            rowSelection={{
              selectedRowKeys,
              onChange: setSelectedRowKeys,
            }}
            pagination={{
              current: page,
              pageSize: limit,
              total: totalItems,
              showSizeChanger: true,
              pageSizeOptions: ['10', '20', '50', '100'],
              showTotal: (total) => `${total} linked SKU(s)`,
              onChange: (nextPage, nextSize) => {
                setPage(nextPage);
                setLimit(nextSize);
              },
            }}
          />
        )}
      </Card>

      <AvailabilityFormModal
        open={modalOpen}
        editingRecord={editingRecord}
        serviceAreas={serviceAreas}
        onClose={() => setModalOpen(false)}
        onSaved={(_, isNew) => {
          setModalOpen(false);
          void msgApi.success(
            isNew ? 'Product availability linked.' : 'Availability updated.',
          );
          setReloadTick((t) => t + 1);
        }}
      />

      <AvailabilityHistoryDrawer
        record={historyRecord}
        onClose={() => setHistoryRecord(null)}
      />
    </Space>
  );
}
