import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Spin,
  Switch,
  Typography,
} from 'antd';
import {
  DEFAULT_LEAD_TIME_HOURS,
  MAX_LEAD_TIME_HOURS,
  MAX_PARTNER_CUSTOM_SKU_LENGTH,
  MIN_LEAD_TIME_HOURS,
  type IPartnerProductDto,
  type IProduct,
  type IProductVariant,
  type IPartnerServiceAreaItem,
  type ISetPartnerProductAvailabilityDto,
} from '@thehomez/shared-types';
import { ApiError } from '../../../services/api-client.ts';
import { availabilityApi } from '../api/availability-client.ts';

interface AvailabilityFormValues {
  productId: string;
  variantId?: string;
  serviceAreaId: string;
  isAvailable: boolean;
  minLeadTimeHours: number;
  partnerCustomSku?: string;
}

export interface AvailabilityFormModalProps {
  open: boolean;
  editingRecord: IPartnerProductDto | null;
  serviceAreas: IPartnerServiceAreaItem[];
  onClose: () => void;
  onSaved: (record: IPartnerProductDto, isNew: boolean) => void;
}

export function AvailabilityFormModal({
  open,
  editingRecord,
  serviceAreas,
  onClose,
  onSaved,
}: AvailabilityFormModalProps) {
  const isEditing = Boolean(editingRecord);
  const [form] = Form.useForm<AvailabilityFormValues>();
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [products, setProducts] = useState<IProduct[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<IProduct | null>(null);
  const [variants, setVariants] = useState<IProductVariant[]>([]);
  const [variantsLoading, setVariantsLoading] = useState(false);

  const activeServiceAreas = useMemo(
    () => serviceAreas.filter((area) => area.isActive),
    [serviceAreas],
  );

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);

    if (editingRecord) {
      form.setFieldsValue({
        productId: editingRecord.productId,
        variantId: editingRecord.variantId ?? undefined,
        serviceAreaId: editingRecord.serviceAreaId,
        isAvailable: editingRecord.isAvailable,
        minLeadTimeHours: editingRecord.minLeadTimeHours,
        partnerCustomSku: editingRecord.partnerCustomSku ?? '',
      });
      setSelectedProduct(null);
      setVariants([]);
      return;
    }

    form.resetFields();
    form.setFieldsValue({
      isAvailable: true,
      minLeadTimeHours: DEFAULT_LEAD_TIME_HOURS,
      serviceAreaId: activeServiceAreas.length === 1 ? activeServiceAreas[0]?.id : undefined,
    });
    setSelectedProduct(null);
    setVariants([]);

    const controller = new AbortController();
    setProductsLoading(true);
    void availabilityApi
      .listPublicProducts(undefined, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setProducts(res.items || []);
        }
      })
      .catch(() => {
        // Non-fatal: user can search in the product select
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setProductsLoading(false);
        }
      });

    return () => controller.abort();
  }, [open, editingRecord, form, activeServiceAreas]);

  const handleProductSearch = (query: string) => {
    setProductsLoading(true);
    void availabilityApi
      .listPublicProducts(query)
      .then((res) => {
        setProducts(res.items || []);
      })
      .catch(() => {
        // Ignore transient search error
      })
      .finally(() => {
        setProductsLoading(false);
      });
  };

  const handleProductChange = (productId: string) => {
    const product = products.find((p) => p.id === productId) ?? null;
    setSelectedProduct(product);
    form.setFieldValue('variantId', undefined);
    setVariants([]);

    if (product?.hasVariants) {
      setVariantsLoading(true);
      void availabilityApi
        .getPublicProductBySlug(product.slug)
        .then((detail) => {
          setVariants((detail.variants || []).filter((v) => v.status === 'ACTIVE'));
        })
        .catch(() => {
          setVariants([]);
        })
        .finally(() => {
          setVariantsLoading(false);
        });
    }
  };

  const handleSubmit = async () => {
    setSubmitError(null);
    let values: AvailabilityFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    const trimmedCustomSku = values.partnerCustomSku?.trim();
    const payload: ISetPartnerProductAvailabilityDto = {
      productId: editingRecord ? editingRecord.productId : values.productId,
      variantId: editingRecord
        ? editingRecord.variantId
        : selectedProduct?.hasVariants
          ? (values.variantId ?? null)
          : null,
      serviceAreaId: editingRecord ? editingRecord.serviceAreaId : values.serviceAreaId,
      isAvailable: values.isAvailable,
      minLeadTimeHours: values.minLeadTimeHours ?? DEFAULT_LEAD_TIME_HOURS,
      ...(trimmedCustomSku ? { partnerCustomSku: trimmedCustomSku } : {}),
    };

    setSaving(true);
    try {
      const saved = await availabilityApi.setAvailability(payload);
      onSaved(saved, !isEditing);
    } catch (err) {
      setSubmitError(
        err instanceof ApiError
          ? err.message
          : 'Unable to save product availability. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={isEditing ? 'Edit Availability Link' : 'Link Product Availability'}
      onCancel={onClose}
      onOk={() => void handleSubmit()}
      okText={isEditing ? 'Save Changes' : 'Save Availability'}
      confirmLoading={saving}
      destroyOnHidden
      width={540}
    >
      <Space direction="vertical" size={14} style={{ width: '100%', marginTop: 8 }}>
        {submitError ? <Alert type="error" showIcon message={submitError} /> : null}

        {isEditing && editingRecord ? (
          <Alert
            type="info"
            showIcon
            message={
              <span>
                Editing{' '}
                <strong>{editingRecord.product?.title || editingRecord.productId}</strong>
                {editingRecord.variant ? ` (${editingRecord.variant.title})` : ''} in{' '}
                <strong>
                  {editingRecord.serviceArea?.name || editingRecord.serviceAreaId}
                </strong>
              </span>
            }
          />
        ) : null}

        <Form form={form} layout="vertical" requiredMark="optional">
          {!isEditing ? (
            <>
              <Form.Item
                name="productId"
                label="Master Catalogue Product"
                rules={[{ required: true, message: 'Select a published product' }]}
              >
                <Select
                  showSearch
                  placeholder="Search by product name, brand, or SKU"
                  filterOption={false}
                  onSearch={handleProductSearch}
                  onChange={handleProductChange}
                  notFoundContent={productsLoading ? <Spin size="small" /> : 'No products found'}
                  options={products.map((p) => ({
                    value: p.id,
                    label: `${p.title} — ${p.brand}${p.sku ? ` (${p.sku})` : ''}`,
                  }))}
                />
              </Form.Item>

              {selectedProduct?.hasVariants ? (
                <Form.Item
                  name="variantId"
                  label="Product Variant"
                  rules={[
                    {
                      required: true,
                      message: 'Select a variant for this multi-variant product',
                    },
                  ]}
                >
                  <Select
                    placeholder="Select variant"
                    loading={variantsLoading}
                    notFoundContent={
                      variantsLoading ? <Spin size="small" /> : 'No active variants found'
                    }
                    options={variants.map((v) => ({
                      value: v.id,
                      label: `${v.title} (${v.sku})`,
                    }))}
                  />
                </Form.Item>
              ) : null}

              <Form.Item
                name="serviceAreaId"
                label="Assigned Service Area"
                rules={[{ required: true, message: 'Select an assigned active service area' }]}
              >
                <Select
                  placeholder="Select service area"
                  options={activeServiceAreas.map((sa) => ({
                    value: sa.id,
                    label: `${sa.name} (${sa.code}) — ${sa.city}`,
                  }))}
                  notFoundContent="No active service areas assigned to your account"
                />
              </Form.Item>
            </>
          ) : null}

          <Form.Item
            name="isAvailable"
            label="Availability Status"
            valuePropName="checked"
          >
            <Switch checkedChildren="In Stock" unCheckedChildren="Out of Stock" />
          </Form.Item>

          <Form.Item
            name="minLeadTimeHours"
            label="Minimum Lead Time (Hours)"
            extra={
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                Integer between {MIN_LEAD_TIME_HOURS} and {MAX_LEAD_TIME_HOURS} hours (30 days).
              </Typography.Text>
            }
            rules={[
              { required: true, message: 'Lead time is required' },
              {
                validator: (_, val) => {
                  if (val === undefined || val === null) return Promise.resolve();
                  if (!Number.isInteger(val) || val < MIN_LEAD_TIME_HOURS || val > MAX_LEAD_TIME_HOURS) {
                    return Promise.reject(
                      new Error(
                        `Enter a whole number between ${MIN_LEAD_TIME_HOURS} and ${MAX_LEAD_TIME_HOURS}`,
                      ),
                    );
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <InputNumber
              min={MIN_LEAD_TIME_HOURS}
              max={MAX_LEAD_TIME_HOURS}
              precision={0}
              style={{ width: '100%' }}
            />
          </Form.Item>

          <Form.Item
            name="partnerCustomSku"
            label="Partner Custom SKU (Optional)"
            rules={[
              {
                max: MAX_PARTNER_CUSTOM_SKU_LENGTH,
                message: `Cannot exceed ${MAX_PARTNER_CUSTOM_SKU_LENGTH} characters`,
              },
              {
                validator: (_, val: string | undefined) => {
                  if (val !== undefined && val.length > 0 && val.trim().length === 0) {
                    return Promise.reject(new Error('Custom SKU cannot be whitespace only'));
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <Input
              placeholder="e.g. YARD-CEM-50KG"
              maxLength={MAX_PARTNER_CUSTOM_SKU_LENGTH}
            />
          </Form.Item>
        </Form>
      </Space>
    </Modal>
  );
}
