import { useEffect, useState } from 'react';
import { Alert, Form, Input, Modal, Select } from 'antd';
import type { IAdminFulfilmentUnitDto, IAdminOrderDetailDto } from '@thehomez/shared-types';
import { orderClient } from '../api/order-client.js';
import { partnerClient } from '../../partners/api/partner-client.js';

interface ReassignPartnerModalProps {
  open: boolean;
  fulfilmentUnit: IAdminFulfilmentUnitDto | null;
  onClose: () => void;
  onSuccess: (updatedOrder: IAdminOrderDetailDto) => void;
}

export function ReassignPartnerModal({
  open,
  fulfilmentUnit,
  onClose,
  onSuccess,
}: ReassignPartnerModalProps) {
  const [form] = Form.useForm<{ newPartnerId: string; reason: string }>();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [partnerOptions, setPartnerOptions] = useState<{ label: string; value: string }[]>([]);
  const [loadingPartners, setLoadingPartners] = useState(false);

  useEffect(() => {
    if (open) {
      setLoadingPartners(true);
      partnerClient
        .listPartners({ status: 'ACTIVE' as any, limit: 50 })
        .then((res) => {
          const opts = res.items.map((p) => ({
            label: `${p.businessName} (${p.phone})`,
            value: p.id,
          }));
          setPartnerOptions(opts);
        })
        .catch(() => {
          // If partner fetch fails, admin can still type partner ID manually
          setPartnerOptions([]);
        })
        .finally(() => {
          setLoadingPartners(false);
        });
    }
  }, [open]);

  const handleCancel = () => {
    form.resetFields();
    setErrorMsg(null);
    onClose();
  };

  const handleFinish = async (values: { newPartnerId: string; reason: string }) => {
    if (!fulfilmentUnit) return;
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const updated = await orderClient.reassignPartner(fulfilmentUnit.id, {
        newPartnerId: values.newPartnerId.trim(),
        reason: values.reason.trim(),
      });
      form.resetFields();
      onSuccess(updated);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to reassign fulfilment unit. Check that partner is ACTIVE and mapped to the order service area.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={`Reassign Fulfilment Unit ${fulfilmentUnit?.fulfilmentUnitNumber || ''}`}
      open={open}
      onOk={() => form.submit()}
      onCancel={handleCancel}
      confirmLoading={submitting}
      okText="Confirm Reassignment"
      okButtonProps={{ 'data-testid': 'confirm-reassign-btn' } as any}
      cancelButtonProps={{ disabled: submitting }}
      destroyOnClose
    >
      <div style={{ marginTop: 12 }}>
        <Alert
          type="info"
          showIcon
          message="Partner Eligibility Rule"
          description={`Currently assigned to ${fulfilmentUnit?.partnerBusinessName || 'partner'}. Target partner must have ACTIVE status and be mapped to the order's service area.`}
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
            name="newPartnerId"
            label="New Partner"
            rules={[
              { required: true, message: 'Please select or enter the new Partner ID' },
              { min: 5, message: 'Partner ID must be valid' },
            ]}
          >
            {partnerOptions.length > 0 ? (
              <Select
                showSearch
                placeholder="Select an active partner..."
                options={partnerOptions}
                filterOption={(input, option) =>
                  (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
                }
                loading={loadingPartners}
                data-testid="reassign-partner-select"
              />
            ) : (
              <Input
                placeholder="Enter 24-character partner ObjectId"
                disabled={submitting}
                data-testid="reassign-partner-input"
              />
            )}
          </Form.Item>

          <Form.Item
            name="reason"
            label="Reassignment Reason"
            rules={[
              { required: true, message: 'Please provide a reason for reassignment' },
              { min: 5, message: 'Reason must be at least 5 characters long' },
              { max: 500, message: 'Reason cannot exceed 500 characters' },
            ]}
          >
            <Input.TextArea
              rows={3}
              placeholder="e.g. Current partner reported stockout; reallocating to nearby hub partner..."
              maxLength={500}
              showCount
              disabled={submitting}
              data-testid="reassign-reason-input"
            />
          </Form.Item>
        </Form>
      </div>
    </Modal>
  );
}
