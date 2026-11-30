import { useState } from 'react';
import { Alert, Form, Input, Modal, Select, Typography } from 'antd';
import {
  FulfilmentStatus,
  PERMITTED_FULFILMENT_TRANSITIONS,
  type IAdminFulfilmentUnitDto,
  type IAdminOrderDetailDto,
} from '@thehomez/shared-types';
import { orderClient } from '../api/order-client.js';

interface UpdateFulfilmentStatusModalProps {
  open: boolean;
  fulfilmentUnit: IAdminFulfilmentUnitDto | null;
  onClose: () => void;
  onSuccess: (updatedOrder: IAdminOrderDetailDto) => void;
}

const statusLabels: Record<FulfilmentStatus, string> = {
  [FulfilmentStatus.PENDING_ASSIGNMENT]: 'Pending Assignment',
  [FulfilmentStatus.ASSIGNED]: 'Assigned',
  [FulfilmentStatus.ACCEPTED]: 'Accepted',
  [FulfilmentStatus.REJECTED]: 'Rejected',
  [FulfilmentStatus.PREPARING]: 'Preparing',
  [FulfilmentStatus.READY_FOR_DISPATCH]: 'Ready for Dispatch',
  [FulfilmentStatus.DISPATCHED]: 'Dispatched',
  [FulfilmentStatus.DELIVERED]: 'Delivered',
  [FulfilmentStatus.FAILED_DELIVERY]: 'Failed Delivery',
  [FulfilmentStatus.CANCELLED]: 'Cancelled',
  [FulfilmentStatus.RETURNED]: 'Returned',
};

export function UpdateFulfilmentStatusModal({
  open,
  fulfilmentUnit,
  onClose,
  onSuccess,
}: UpdateFulfilmentStatusModalProps) {
  const [form] = Form.useForm<{ status: FulfilmentStatus; reason: string }>();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentStatus = fulfilmentUnit?.fulfilmentStatus;
  const availableNextStatuses = currentStatus ? PERMITTED_FULFILMENT_TRANSITIONS[currentStatus] || [] : [];

  const handleCancel = () => {
    form.resetFields();
    setErrorMsg(null);
    onClose();
  };

  const handleFinish = async (values: { status: FulfilmentStatus; reason: string }) => {
    if (!fulfilmentUnit) return;
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const updated = await orderClient.updateFulfilmentStatus(fulfilmentUnit.id, {
        status: values.status,
        reason: values.reason.trim(),
      });
      form.resetFields();
      onSuccess(updated);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to update fulfilment status. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={`Update Status: ${fulfilmentUnit?.fulfilmentUnitNumber || ''}`}
      open={open}
      onOk={() => form.submit()}
      onCancel={handleCancel}
      confirmLoading={submitting}
      okText="Apply Status Change"
      okButtonProps={{ 'data-testid': 'confirm-status-update-btn' } as any}
      cancelButtonProps={{ disabled: submitting }}
      destroyOnClose
    >
      <div style={{ marginTop: 12 }}>
        <Typography.Paragraph>
          Current status: <strong>{currentStatus ? statusLabels[currentStatus] || currentStatus : '—'}</strong>
        </Typography.Paragraph>

        {availableNextStatuses.length === 0 ? (
          <Alert
            type="info"
            message="Terminal Status"
            description="This fulfilment unit is in a terminal state. No further status transitions are permitted."
          />
        ) : (
          <>
            {errorMsg && (
              <Alert
                type="error"
                showIcon
                closable
                message={errorMsg}
                style={{ marginBottom: 16 }}
              />
            )}

            <Form form={form} layout="vertical" onFinish={handleFinish}>
              <Form.Item
                name="status"
                label="New Fulfilment Status"
                rules={[{ required: true, message: 'Please select target status' }]}
              >
                <Select
                  placeholder="Select valid transition..."
                  options={availableNextStatuses.map((s) => ({
                    value: s,
                    label: statusLabels[s] || s,
                  }))}
                  data-testid="update-fulfilment-status-select"
                />
              </Form.Item>

              <Form.Item
                name="reason"
                label="Transition Reason"
                rules={[
                  { required: true, message: 'Please provide a reason for status change' },
                  { min: 5, message: 'Reason must be at least 5 characters long' },
                  { max: 500, message: 'Reason cannot exceed 500 characters' },
                ]}
              >
                <Input.TextArea
                  rows={3}
                  placeholder="e.g. Partner confirmed material loaded into delivery vehicle..."
                  maxLength={500}
                  showCount
                  disabled={submitting}
                  data-testid="update-status-reason-input"
                />
              </Form.Item>
            </Form>
          </>
        )}
      </div>
    </Modal>
  );
}
