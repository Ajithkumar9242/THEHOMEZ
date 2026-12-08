import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Drawer,
  Form,
  Input,
  Row,
  Select,
  Space,
  Switch,
  Typography,
} from 'antd';
import type {
  ICreateNotificationTemplateDto,
  INotificationTemplate,
  INotificationTemplatePreviewResult,
  IUpdateNotificationTemplateDto,
  NotificationChannel,
} from '@thehomez/shared-types';
import { ApiError } from '../../../services/api-client.js';
import { notificationsClient } from '../api/notifications-client.js';

const { Text } = Typography;

export interface TemplateFormDrawerProps {
  open: boolean;
  mode: 'create' | 'edit';
  template?: INotificationTemplate | null;
  onClose: () => void;
  onSuccess: (saved: INotificationTemplate) => void;
}

interface FormValues {
  code: string;
  eventCode: string;
  name: string;
  channel: NotificationChannel;
  subject?: string;
  body: string;
  variablesText: string;
  providerTemplateId?: string;
  isActive: boolean;
}

export function TemplateFormDrawer({
  open,
  mode,
  template,
  onClose,
  onSuccess,
}: TemplateFormDrawerProps) {
  const [form] = Form.useForm<FormValues>();
  const [submitting, setSubmitting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewResult, setPreviewResult] = useState<INotificationTemplatePreviewResult | null>(null);

  const selectedChannel = Form.useWatch('channel', form);

  useEffect(() => {
    if (!open) {
      form.resetFields();
      setErrorMsg(null);
      setPreviewResult(null);
      return;
    }
    if (mode === 'edit' && template) {
      form.setFieldsValue({
        code: template.code,
        eventCode: template.eventCode,
        name: template.name,
        channel: template.channel,
        subject: template.subject ?? '',
        body: template.body,
        variablesText: template.variables.join(', '),
        providerTemplateId: template.providerTemplateId ?? '',
        isActive: template.isActive,
      });
    } else {
      form.setFieldsValue({
        code: '',
        eventCode: '',
        name: '',
        channel: 'SMS',
        subject: '',
        body: '',
        variablesText: '',
        providerTemplateId: '',
        isActive: true,
      });
    }
    setErrorMsg(null);
    setPreviewResult(null);
  }, [open, mode, template, form]);

  const parseVariables = (raw: string): string[] =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

  const handlePreview = async () => {
    setErrorMsg(null);
    setPreviewing(true);
    try {
      const values = form.getFieldsValue();
      const variables = parseVariables(values.variablesText || '');
      const sampleValues: Record<string, string> = {};
      for (const v of variables) {
        sampleValues[v] = `[${v}]`;
      }
      const res = await notificationsClient.previewTemplate({
        subject: values.subject?.trim() || undefined,
        body: values.body || '',
        variables,
        sampleValues,
      });
      setPreviewResult(res);
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Preview failed');
    } finally {
      setPreviewing(false);
    }
  };

  const handleSubmit = async (values: FormValues) => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const variables = parseVariables(values.variablesText || '');
      if (mode === 'create') {
        const dto: ICreateNotificationTemplateDto = {
          code: values.code.trim().toUpperCase(),
          eventCode: values.eventCode.trim().toUpperCase(),
          name: values.name.trim(),
          channel: values.channel,
          subject: values.subject?.trim() || undefined,
          body: values.body.trim(),
          variables,
          providerTemplateId: values.providerTemplateId?.trim() || undefined,
          isActive: values.isActive,
        };
        const created = await notificationsClient.createTemplate(dto);
        onSuccess(created);
        onClose();
      } else if (mode === 'edit' && template) {
        const dto: IUpdateNotificationTemplateDto = {
          name: values.name.trim(),
          subject: values.subject?.trim() || undefined,
          body: values.body.trim(),
          variables,
          providerTemplateId: values.providerTemplateId?.trim() || undefined,
          isActive: values.isActive,
        };
        const updated = await notificationsClient.updateTemplate(template.id, dto);
        onSuccess(updated);
        onClose();
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed to save notification template');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer
      title={mode === 'create' ? 'Create Notification Template' : `Edit Template — ${template?.code ?? ''}`}
      open={open}
      onClose={onClose}
      width={600}
      destroyOnClose
      extra={
        <Space>
          <Button onClick={handlePreview} loading={previewing}>
            Preview
          </Button>
          <Button onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="primary" onClick={() => form.submit()} loading={submitting}>
            {mode === 'create' ? 'Create Template' : 'Save Changes'}
          </Button>
        </Space>
      }
    >
      {errorMsg && (
        <Alert
          type="error"
          showIcon
          message="Template Validation Error"
          description={errorMsg}
          style={{ marginBottom: 16 }}
        />
      )}

      <Form form={form} layout="vertical" onFinish={handleSubmit} requiredMark="optional">
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              name="code"
              label="Template Code"
              rules={[
                { required: true, message: 'Template code is required' },
                { pattern: /^[A-Z0-9_]{3,64}$/, message: '3-64 uppercase alphanumeric or underscores' },
              ]}
            >
              <Input
                placeholder="e.g. ORDER_PLACED_SMS"
                disabled={mode === 'edit'}
                onChange={(e) => form.setFieldValue('code', e.target.value.toUpperCase())}
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="eventCode"
              label="Event Code"
              rules={[
                { required: true, message: 'Event code is required' },
                { pattern: /^[A-Z0-9_]{3,64}$/, message: '3-64 uppercase alphanumeric or underscores' },
              ]}
            >
              <Input
                placeholder="e.g. ORDER_PLACED"
                disabled={mode === 'edit'}
                onChange={(e) => form.setFieldValue('eventCode', e.target.value.toUpperCase())}
              />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={12}>
          <Col span={14}>
            <Form.Item
              name="name"
              label="Template Name"
              rules={[{ required: true, message: 'Template name is required' }]}
            >
              <Input placeholder="e.g. Order Confirmation SMS" />
            </Form.Item>
          </Col>
          <Col span={10}>
            <Form.Item name="channel" label="Channel" rules={[{ required: true }]}>
              <Select
                disabled={mode === 'edit'}
                options={[
                  { label: 'SMS (MSG91)', value: 'SMS' },
                  { label: 'EMAIL (Brevo/SMTP)', value: 'EMAIL' },
                  { label: 'PUSH (FCM)', value: 'PUSH' },
                ]}
              />
            </Form.Item>
          </Col>
        </Row>

        {(selectedChannel === 'EMAIL' || selectedChannel === 'PUSH') && (
          <Form.Item
            name="subject"
            label="Subject / Push Title"
            rules={[{ required: true, message: 'Subject/title is required for EMAIL and PUSH' }]}
          >
            <Input placeholder="e.g. Order {{orderNumber}} confirmed" />
          </Form.Item>
        )}

        <Form.Item
          name="variablesText"
          label="Declared Variables (comma-separated)"
          tooltip="Placeholders like {{orderNumber}} in subject/body must be listed here."
        >
          <Input placeholder="e.g. customerName, orderNumber" />
        </Form.Item>

        <Form.Item
          name="body"
          label="Body Template"
          rules={[{ required: true, message: 'Body template is required' }]}
        >
          <Input.TextArea rows={4} placeholder="Hello {{customerName}}, your order {{orderNumber}} is confirmed." />
        </Form.Item>

        <Row gutter={12}>
          <Col span={16}>
            <Form.Item name="providerTemplateId" label="Provider Template / DLT ID (Optional)">
              <Input placeholder="e.g. MSG91 DLT ID or Brevo template ID" />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="isActive" label="Active" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
        </Row>
      </Form>

      {previewResult && (
        <Card size="small" title="Rendered Preview" style={{ marginTop: 12 }}>
          <Space direction="vertical" size="small" style={{ width: '100%' }}>
            {previewResult.renderedSubject && (
              <div>
                <Text strong>Subject: </Text>
                <Text>{previewResult.renderedSubject}</Text>
              </div>
            )}
            <div>
              <Text strong>Body: </Text>
              <Text>{previewResult.renderedBody}</Text>
            </div>
          </Space>
        </Card>
      )}
    </Drawer>
  );
}
