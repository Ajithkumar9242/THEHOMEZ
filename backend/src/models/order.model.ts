import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  ParentOrderStatus,
  PaymentStatus,
  type IAdminOrderLineItem,
  type ICheckoutDeliveryAddressSnapshot,
} from '@thehomez/shared-types';

export interface IOrderStatusHistoryDocument {
  status: ParentOrderStatus;
  changedBy: string;
  timestamp: Date;
  reason?: string;
}

export interface IOrderPaymentDetails {
  gateway?: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  amountPaise: number;
  status: PaymentStatus;
  paidAt?: Date;
}

export interface IOrderDocument extends Document {
  orderNumber: string;
  customerId: Types.ObjectId;
  customerSegment: 'B2B' | 'B2C';
  customerSnapshot: {
    name: string;
    phone: string;
    email?: string;
  };
  deliveryAddressSnapshot: ICheckoutDeliveryAddressSnapshot;
  serviceAreaId: Types.ObjectId;
  serviceAreaSnapshot: {
    code: string;
    name: string;
    city: string;
    state: string;
  };
  items: IAdminOrderLineItem[];
  materialSubtotalPaise: number;
  deliveryFeePaise: number;
  taxTotalPaise: number;
  grandTotalPaise: number;
  currency: 'INR';
  orderStatus: ParentOrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod?: string;
  paymentDetails?: IOrderPaymentDetails;
  statusHistory: IOrderStatusHistoryDocument[];
  cancellationReason?: string;
  cancelledAt?: Date;
  cancelledBy?: string;
  fulfilmentUnitIds: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const lineItemSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, required: true },
    variantId: { type: Schema.Types.ObjectId, default: null },
    sku: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    brand: { type: String, required: true, trim: true },
    unitCode: { type: String, required: true, trim: true },
    quantityPrecision: { type: Number, required: true, default: 0 },
    quantity: { type: String, required: true, trim: true },
    unitPricePaise: { type: Number, required: true },
    lineSubtotalPaise: { type: Number, required: true },
    taxRatePercentage: { type: Number, default: 0 },
    taxPaise: { type: Number, default: 0 },
  },
  { _id: false },
);

const deliveryAddressSchema = new Schema(
  {
    addressId: { type: String, required: true },
    label: { type: String, required: true },
    recipientName: { type: String, required: true },
    phone: { type: String, required: true },
    streetAddress: { type: String, required: true },
    landmark: { type: String, default: null },
    city: { type: String, required: true },
    state: { type: String, required: true },
    pincode: { type: String, required: true },
    siteContactPerson: { type: Schema.Types.Mixed, default: null },
    heavyVehicleAccessInstructions: { type: String, default: null },
  },
  { _id: false },
);

const serviceAreaSchema = new Schema(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
  },
  { _id: false },
);

const customerSnapshotSchema = new Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String, default: null },
  },
  { _id: false },
);

const statusHistorySchema = new Schema(
  {
    status: {
      type: String,
      enum: Object.values(ParentOrderStatus),
      required: true,
    },
    changedBy: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
    reason: { type: String, default: null },
  },
  { _id: false },
);

const orderSchema = new Schema<IOrderDocument>(
  {
    orderNumber: {
      type: String,
      required: [true, 'orderNumber is required'],
      unique: true,
      trim: true,
      uppercase: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'customerId is required'],
      index: true,
    },
    customerSegment: {
      type: String,
      enum: ['B2B', 'B2C'],
      required: [true, 'customerSegment is required'],
    },
    customerSnapshot: {
      type: customerSnapshotSchema,
      required: [true, 'customerSnapshot is required'],
    },
    deliveryAddressSnapshot: {
      type: deliveryAddressSchema,
      required: [true, 'deliveryAddressSnapshot is required'],
    },
    serviceAreaId: {
      type: Schema.Types.ObjectId,
      ref: 'ServiceArea',
      required: [true, 'serviceAreaId is required'],
      index: true,
    },
    serviceAreaSnapshot: {
      type: serviceAreaSchema,
      required: [true, 'serviceAreaSnapshot is required'],
    },
    items: {
      type: [lineItemSchema],
      required: [true, 'Order items are required'],
      validate: [(val: unknown[]) => val.length > 0, 'Order must contain at least one line item'],
    },
    materialSubtotalPaise: {
      type: Number,
      required: [true, 'materialSubtotalPaise is required'],
      min: [0, 'materialSubtotalPaise cannot be negative'],
    },
    deliveryFeePaise: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'deliveryFeePaise cannot be negative'],
    },
    taxTotalPaise: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'taxTotalPaise cannot be negative'],
    },
    grandTotalPaise: {
      type: Number,
      required: [true, 'grandTotalPaise is required'],
      min: [0, 'grandTotalPaise cannot be negative'],
    },
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
    },
    orderStatus: {
      type: String,
      enum: Object.values(ParentOrderStatus),
      default: ParentOrderStatus.CONFIRMED,
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: Object.values(PaymentStatus),
      default: PaymentStatus.PENDING,
      index: true,
    },
    paymentMethod: {
      type: String,
      default: 'ONLINE',
    },
    paymentDetails: {
      gateway: { type: String, default: null },
      gatewayOrderId: { type: String, default: null },
      gatewayPaymentId: { type: String, default: null },
      amountPaise: { type: Number, default: 0 },
      status: {
        type: String,
        enum: Object.values(PaymentStatus),
        default: PaymentStatus.PENDING,
      },
      paidAt: { type: Date, default: null },
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
    cancellationReason: {
      type: String,
      default: null,
      maxlength: [500, 'cancellationReason cannot exceed 500 characters'],
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancelledBy: {
      type: String,
      default: null,
    },
    fulfilmentUnitIds: [
      {
        type: Schema.Types.ObjectId,
        ref: 'FulfilmentUnit',
      },
    ],
  },
  {
    timestamps: true,
    collection: 'orders',
    autoIndex: true,
  },
);

orderSchema.index({ customerId: 1, createdAt: -1 });
orderSchema.index({ orderStatus: 1, createdAt: -1 });
orderSchema.index({ paymentStatus: 1, createdAt: -1 });
orderSchema.index({ serviceAreaId: 1, createdAt: -1 });
orderSchema.index({ createdAt: -1 });

export const OrderModel: Model<IOrderDocument> =
  mongoose.models.Order || mongoose.model<IOrderDocument>('Order', orderSchema);
