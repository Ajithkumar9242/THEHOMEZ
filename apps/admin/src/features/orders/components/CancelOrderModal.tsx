import { useState } from 'react';
import { Alert, Form, Input, Modal } from 'antd';
import type { IAdminOrderDetailDto } from '@thehomez/shared-types';
import { orderClient } from '../api/order-client.js';

interface CancelOrderModalProps {
  open: boolean;
  order: IAdminOrderDetailDto | null;
  onClose: () => void;
  onSuccess: (updatedOrder: IAdminOrderDetailDto) => void;
}

export function CancelOrderModal({
  open,
  order,
  onClose,
  onSuccess,
}: CancelOrderModalProps) {
  const [form] = Form.useForm<{ reason: string }>();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCancel = () => {
    form.resetFields();
    setErrorMsg(null);
    onClose();
  };

  const handleFinish = async (values: { reason: string }) => {
    if (!order) return;
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const updated = await orderClient.cancelOrder(order.id, {
        reason: values.reason.trim(),
      });
      form.resetFields();
      onSuccess(updated);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to cancel the order. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={`Cancel Order ${order?.orderNumber || ''}`}
      open={open}
      onOk={() => form.submit()}
      onCancel={handleCancel}
      confirmLoading={submitting}
      okText="Confirm Order Cancellation"
      okButtonProps={{ danger: true, 'data-testid': 'confirm-cancel-order-btn' } as any}
      cancelButtonProps={{ disabled: submitting }}
      destroyOnClose
    >
      <div style={{ marginTop: 12 }}>
        <Alert
          type="warning"
          showIcon
          message="Administrative Cancellation"
          description="Cancelling this order will cascade cancellation to all active child fulfilment units. If payment was collected, the payment status will update to REFUND_PENDING."
          style={{ marginBottom: 16 }}
        />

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
            name="reason"
            label="Cancellation Reason"
            rules={[
              { required: true, message: 'Please provide a reason for cancellation' },
              { min: 5, message: 'Reason must be at least 5 characters long' },
              { max: 500, message: 'Reason cannot exceed 500 characters' },
            ]}
          >
            <Input.TextArea
              rows={4}
              placeholder="e.g. Customer requested immediate cancellation due to site delay..."
              maxLength={500}
              showCount
              disabled={submitting}
              data-testid="cancel-order-reason-input"
            />
          </Form.Item>
        </Form>
      </div>
    </Modal>
  );
}
