import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Result,
  Row,
  Skeleton,
  Space,
  Table,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import {
  ArrowLeftOutlined,
  CloseCircleOutlined,
  SwapOutlined,
  SyncOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useNavigate, useParams } from 'react-router-dom';
import {
  formatPaiseToINR,
  FulfilmentStatus,
  ParentOrderStatus,
  PermissionCode,
  type IAdminFulfilmentUnitDto,
  type IAdminOrderDetailDto,
  type IAdminOrderLineItem,
} from '@thehomez/shared-types';
import { ApiError } from '../../../services/api-client.js';
import { useAuth } from '../../../providers/AuthProvider.js';
import { useOrderDetail } from '../hooks/useOrderDetail.js';
import { OrderStatusBadge } from '../components/OrderStatusBadge.js';
import { PaymentStatusBadge } from '../components/PaymentStatusBadge.js';
import { FulfilmentStatusBadge } from '../components/FulfilmentStatusBadge.js';
import { OrderError } from '../components/OrderError.js';
import { CancelOrderModal } from '../components/CancelOrderModal.js';
import { ReassignPartnerModal } from '../components/ReassignPartnerModal.js';
import { UpdateFulfilmentStatusModal } from '../components/UpdateFulfilmentStatusModal.js';

function formatDate(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

export function OrderDetailPage() {
  const { orderId = '' } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const canRead = user?.permissions.includes(PermissionCode.ORDER_READ) ?? false;
  const canCancel = user?.permissions.includes(PermissionCode.ORDER_CANCEL) ?? false;
  const canReassign = user?.permissions.includes(PermissionCode.ORDER_REASSIGN) ?? false;
  const canUpdateFulfilment = user?.permissions.includes(PermissionCode.FULFILMENT_UPDATE) ?? false;

  const { order, loading, error, retry, setOrder } = useOrderDetail(orderId, {
    enabled: canRead,
  });

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [reassignModalOpen, setReassignModalOpen] = useState(false);
  const [updateStatusModalOpen, setUpdateStatusModalOpen] = useState(false);
  const [selectedUnit, setSelectedUnit] = useState<IAdminFulfilmentUnitDto | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  if (!canRead) {
    return (
      <Alert
        type="error"
        showIcon
        role="alert"
        message="ORDER_READ permission required"
        description="Your account does not have permission to view order details. The orders API was not requested."
      />
    );
  }

  const isNotFound =
    error instanceof ApiError && (error.status === 404 || error.code === 'ORDER_NOT_FOUND');

  const handleOrderUpdated = (updated: IAdminOrderDetailDto, successMessage: string) => {
    setOrder(updated);
    setFeedback({ type: 'success', message: successMessage });
    setCancelModalOpen(false);
    setReassignModalOpen(false);
    setUpdateStatusModalOpen(false);
    setSelectedUnit(null);
  };

  const isTerminalOrder =
    order?.orderStatus === ParentOrderStatus.CANCELLED ||
    order?.orderStatus === ParentOrderStatus.FULFILLED ||
    order?.orderStatus === ParentOrderStatus.FAILED;

  const cancellationEntry = order?.statusHistory
    ?.slice()
    .reverse()
    .find((h) => h.status === ParentOrderStatus.CANCELLED);

  const itemColumns = [
    { title: 'SKU', dataIndex: 'sku', key: 'sku', width: 140 },
    { title: 'Item Title', dataIndex: 'title', key: 'title' },
    { title: 'Brand', dataIndex: 'brand', key: 'brand', width: 140 },
    {
      title: 'Quantity',
      dataIndex: 'quantity',
      key: 'quantity',
      width: 120,
      render: (val: string, r: IAdminOrderLineItem) => `${val} ${r.unitCode}`,
    },
    {
      title: 'Unit Price',
      dataIndex: 'unitPricePaise',
      key: 'unitPricePaise',
      width: 130,
      render: (val: number) => formatPaiseToINR(val),
    },
    {
      title: 'Line Subtotal',
      dataIndex: 'lineSubtotalPaise',
      key: 'lineSubtotalPaise',
      width: 140,
      render: (val: number) => formatPaiseToINR(val),
    },
  ];

  return (
    <div className="order-detail-page" data-testid="order-detail-page">
      <div style={{ marginBottom: 16 }}>
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          onClick={() => navigate('/orders')}
          aria-label="Back to order directory"
        >
          Back to Orders
        </Button>
      </div>

      {feedback && (
        <Alert
          type={feedback.type}
          showIcon
          closable
          onClose={() => setFeedback(null)}
          message={feedback.message}
          style={{ marginBottom: 16 }}
        />
      )}

      {loading ? (
        <Card variant="borderless">
          <Skeleton active paragraph={{ rows: 12 }} />
        </Card>
      ) : isNotFound ? (
        <Card variant="borderless">
          <Result
            status="404"
            title="Order Not Found"
            subTitle={`No order was found with identifier "${orderId}". The order identifier may be invalid.`}
            extra={
              <Button type="primary" onClick={() => navigate('/orders')}>
                Return to Orders
              </Button>
            }
          />
        </Card>
      ) : error ? (
        <OrderError error={error} retry={retry} />
      ) : order ? (
        <Space direction="vertical" size="large" style={{ width: '100%' }}>
          {/* Top Banner Card */}
          <Card variant="borderless">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
              <div>
                <Typography.Text type="secondary" style={{ fontSize: 12, textTransform: 'uppercase', fontWeight: 700 }}>
                  Order Overview
                </Typography.Text>
                <Typography.Title level={2} style={{ margin: '4px 0', fontFamily: 'monospace' }}>
                  {order.orderNumber}
                </Typography.Title>
                <Space size="middle" wrap style={{ marginTop: 8 }}>
                  <OrderStatusBadge status={order.orderStatus} />
                  <PaymentStatusBadge status={order.paymentStatus} />
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    Placed on {formatDate(order.createdAt)}
                  </Typography.Text>
                </Space>
              </div>

              <Space wrap>
                {canCancel && !isTerminalOrder && (
                  <Button
                    danger
                    icon={<CloseCircleOutlined />}
                    onClick={() => setCancelModalOpen(true)}
                    data-testid="cancel-order-button"
                  >
                    Cancel Order
                  </Button>
                )}
              </Space>
            </div>

            {order.orderStatus === ParentOrderStatus.CANCELLED && (
              <Alert
                type="error"
                showIcon
                message="Order Cancelled"
                description={`Cancelled${cancellationEntry ? ` at ${formatDate(cancellationEntry.timestamp)}` : ''}. Reason: ${cancellationEntry?.reason || 'Administrative cancellation'}`}
                style={{ marginTop: 16 }}
              />
            )}
          </Card>

          <Row gutter={[16, 16]}>
            {/* Customer Details */}
            <Col xs={24} md={12}>
              <Card title="Customer Information" variant="borderless" style={{ height: '100%' }}>
                <Descriptions column={1} size="small" bordered>
                  <Descriptions.Item label="Customer Name">
                    <strong>{order.customerName}</strong>
                  </Descriptions.Item>
                  <Descriptions.Item label="Customer Phone">
                    {order.customerPhone}
                  </Descriptions.Item>
                  <Descriptions.Item label="Customer Segment">
                    <Tag color={order.customerSegment === 'B2B' ? 'purple' : 'blue'}>
                      {order.customerSegment}
                    </Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="Customer Account">
                    <Button
                      type="link"
                      size="small"
                      icon={<UserOutlined />}
                      onClick={() => navigate(`/customers/${encodeURIComponent(order.customerId)}`)}
                      style={{ paddingLeft: 0 }}
                    >
                      View Customer Profile
                    </Button>
                  </Descriptions.Item>
                </Descriptions>
              </Card>
            </Col>

            {/* Delivery Site Details */}
            <Col xs={24} md={12}>
              <Card title="Delivery Site Information" variant="borderless" style={{ height: '100%' }}>
                <Descriptions column={1} size="small" bordered>
                  <Descriptions.Item label="Address">
                    {order.deliveryAddress.streetAddress}
                    {order.deliveryAddress.landmark && ` (Near ${order.deliveryAddress.landmark})`}
                  </Descriptions.Item>
                  <Descriptions.Item label="City & State">
                    {order.deliveryAddress.city}, {order.deliveryAddress.state}
                  </Descriptions.Item>
                  <Descriptions.Item label="Pincode">
                    <strong>{order.deliveryAddress.pincode}</strong>
                  </Descriptions.Item>
                  <Descriptions.Item label="Site Contact">
                    {order.deliveryAddress.siteContactPerson
                      ? `${order.deliveryAddress.siteContactPerson.name} (${order.deliveryAddress.siteContactPerson.phone})`
                      : `${order.deliveryAddress.recipientName} (${order.deliveryAddress.phone})`}
                  </Descriptions.Item>
                  <Descriptions.Item label="Vehicle Access">
                    {order.deliveryAddress.heavyVehicleAccessInstructions || 'Standard access'}
                  </Descriptions.Item>
                </Descriptions>
              </Card>
            </Col>
          </Row>

          {/* Financial Breakdown */}
          <Card title="Financial Breakdown" variant="borderless">
            <Descriptions column={{ xs: 1, sm: 2, md: 3 }} size="small" bordered>
              <Descriptions.Item label="Material Subtotal">
                {formatPaiseToINR(order.materialSubtotalPaise)}
              </Descriptions.Item>
              <Descriptions.Item label="Delivery Fee">
                {formatPaiseToINR(order.deliveryFeePaise)}
              </Descriptions.Item>
              <Descriptions.Item label="GST Tax Total">
                {formatPaiseToINR(order.taxTotalPaise)}
              </Descriptions.Item>
              <Descriptions.Item label="Grand Total">
                <strong style={{ fontSize: 16, color: '#0958d9' }}>
                  {formatPaiseToINR(order.grandTotalPaise)}
                </strong>
              </Descriptions.Item>
              <Descriptions.Item label="Payment Method">
                {order.paymentMethod || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Payment Reference">
                {order.paymentDetails?.gatewayPaymentId || order.paymentDetails?.gatewayOrderId || '—'}
              </Descriptions.Item>
            </Descriptions>
          </Card>

          {/* Order Items Table */}
          <Card title={`Order Line Items (${order.items.length})`} variant="borderless">
            <Table<IAdminOrderLineItem>
              rowKey="sku"
              columns={itemColumns}
              dataSource={order.items}
              pagination={false}
              size="small"
              scroll={{ x: 700 }}
            />
          </Card>

          {/* Fulfilment Units */}
          <Card title={`Fulfilment Units (${order.fulfilmentUnits.length})`} variant="borderless">
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              {order.fulfilmentUnits.map((unit) => {
                const isUnitTerminal =
                  unit.fulfilmentStatus === FulfilmentStatus.DELIVERED ||
                  unit.fulfilmentStatus === FulfilmentStatus.CANCELLED ||
                  unit.fulfilmentStatus === FulfilmentStatus.RETURNED;

                const canReassignUnit =
                  canReassign &&
                  !isUnitTerminal &&
                  unit.fulfilmentStatus !== FulfilmentStatus.DISPATCHED &&
                  unit.fulfilmentStatus !== FulfilmentStatus.FAILED_DELIVERY;

                const canUpdateUnit = canUpdateFulfilment && !isUnitTerminal;

                return (
                  <Card
                    key={unit.id}
                    type="inner"
                    title={
                      <Space wrap>
                        <span style={{ fontFamily: 'monospace' }}>{unit.fulfilmentUnitNumber}</span>
                        <FulfilmentStatusBadge status={unit.fulfilmentStatus} />
                        <Tag>{unit.deliveryMode}</Tag>
                      </Space>
                    }
                    extra={
                      <Space wrap>
                        {canReassignUnit && (
                          <Button
                            size="small"
                            icon={<SwapOutlined />}
                            onClick={() => {
                              setSelectedUnit(unit);
                              setReassignModalOpen(true);
                            }}
                            data-testid={`reassign-unit-btn-${unit.id}`}
                          >
                            Reassign Partner
                          </Button>
                        )}
                        {canUpdateUnit && (
                          <Button
                            size="small"
                            type="primary"
                            icon={<SyncOutlined />}
                            onClick={() => {
                              setSelectedUnit(unit);
                              setUpdateStatusModalOpen(true);
                            }}
                            data-testid={`update-status-unit-btn-${unit.id}`}
                          >
                            Update Status
                          </Button>
                        )}
                      </Space>
                    }
                  >
                    <Row gutter={[16, 16]}>
                      <Col xs={24} md={10}>
                        <Descriptions column={1} size="small">
                          <Descriptions.Item label="Assigned Partner">
                            <strong>{unit.partnerBusinessName || unit.partnerName || unit.partnerId}</strong>
                          </Descriptions.Item>
                          <Descriptions.Item label="Subtotal">
                            {formatPaiseToINR(unit.subtotalPaise)}
                          </Descriptions.Item>
                          <Descriptions.Item label="Delivery Fee">
                            {formatPaiseToINR(unit.deliveryFeePaise)}
                          </Descriptions.Item>
                          <Descriptions.Item label="Total">
                            <strong>{formatPaiseToINR(unit.totalPaise)}</strong>
                          </Descriptions.Item>
                          <Descriptions.Item label="Created At">
                            {formatDate(unit.createdAt)}
                          </Descriptions.Item>
                        </Descriptions>
                      </Col>

                      <Col xs={24} md={14}>
                        <Typography.Text strong style={{ fontSize: 12 }}>
                          Unit Items ({unit.items.length}):
                        </Typography.Text>
                        <ul style={{ paddingLeft: 18, marginTop: 4, marginBottom: 12 }}>
                          {unit.items.map((it, idx) => (
                            <li key={idx} style={{ fontSize: 13 }}>
                              {it.title} (SKU: {it.sku}) — Qty: {it.quantity} {it.unitCode} × {formatPaiseToINR(it.unitPricePaise)} = {formatPaiseToINR(it.lineSubtotalPaise)}
                            </li>
                          ))}
                        </ul>

                        <Typography.Text strong style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
                          Status Timeline:
                        </Typography.Text>
                        <Timeline
                          items={unit.statusHistory.map((h, idx) => ({
                            key: idx,
                            children: (
                              <div>
                                <Space>
                                  <strong>{h.status}</strong>
                                  <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                                    {formatDate(h.timestamp)}
                                  </Typography.Text>
                                </Space>
                                {h.reason && (
                                  <div style={{ fontSize: 12, color: '#64748b' }}>
                                    Reason: {h.reason}
                                  </div>
                                )}
                              </div>
                            ),
                          }))}
                        />
                      </Col>
                    </Row>
                  </Card>
                );
              })}
            </Space>
          </Card>

          {/* Audit Logs */}
          <Card title={`Order Audit Trail (${order.auditLogs.length})`} variant="borderless">
            {order.auditLogs.length === 0 ? (
              <Typography.Text type="secondary">No administrative audit records logged yet.</Typography.Text>
            ) : (
              <Timeline
                items={order.auditLogs.map((log) => ({
                  key: log.id,
                  children: (
                    <Space direction="vertical" size={2}>
                      <Space wrap>
                        <Tag color="geekblue">{log.action}</Tag>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {formatDate(log.createdAt)}
                        </Typography.Text>
                        <Typography.Text style={{ fontSize: 12 }}>
                          by {log.actorEmail || log.actorId}
                        </Typography.Text>
                      </Space>
                      {log.reason && (
                        <Typography.Text style={{ fontSize: 13 }}>
                          <strong>Reason:</strong> {log.reason}
                        </Typography.Text>
                      )}
                    </Space>
                  ),
                }))}
              />
            )}
          </Card>
        </Space>
      ) : null}

      {/* Action Modals */}
      <CancelOrderModal
        open={cancelModalOpen}
        order={order}
        onClose={() => setCancelModalOpen(false)}
        onSuccess={(updated) => handleOrderUpdated(updated, 'Parent order cancelled successfully.')}
      />

      <ReassignPartnerModal
        open={reassignModalOpen}
        fulfilmentUnit={selectedUnit}
        onClose={() => {
          setReassignModalOpen(false);
          setSelectedUnit(null);
        }}
        onSuccess={(updated) =>
          handleOrderUpdated(updated, 'Fulfilment unit reassigned to partner successfully.')
        }
      />

      <UpdateFulfilmentStatusModal
        open={updateStatusModalOpen}
        fulfilmentUnit={selectedUnit}
        onClose={() => {
          setUpdateStatusModalOpen(false);
          setSelectedUnit(null);
        }}
        onSuccess={(updated) =>
          handleOrderUpdated(updated, 'Fulfilment status updated successfully.')
        }
      />
    </div>
  );
}
