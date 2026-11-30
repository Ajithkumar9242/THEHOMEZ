import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import {
  FulfilmentStatus,
  type DeliveryMode,
  type IAdminOrderLineItem,
} from '@thehomez/shared-types';

export interface IFulfilmentStatusHistoryDocument {
  status: FulfilmentStatus;
  changedBy: string;
  timestamp: Date;
  reason?: string;
}

export interface IFulfilmentUnitDocument extends Document {
  fulfilmentUnitNumber: string;
  parentOrderId: Types.ObjectId;
  partnerId: Types.ObjectId;
  deliveryMode: DeliveryMode;
  items: IAdminOrderLineItem[];
  subtotalPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  fulfilmentStatus: FulfilmentStatus;
  statusHistory: IFulfilmentStatusHistoryDocument[];
  reassignedFromPartnerId?: Types.ObjectId;
  reassignmentReason?: string;
  reassignedAt?: Date;
  cancellationReason?: string;
  cancelledAt?: Date;
  cancelledBy?: string;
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

const fulfilmentStatusHistorySchema = new Schema(
  {
    status: {
      type: String,
      enum: Object.values(FulfilmentStatus),
      required: true,
    },
    changedBy: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
    reason: { type: String, default: null },
  },
  { _id: false },
);

const fulfilmentUnitSchema = new Schema<IFulfilmentUnitDocument>(
  {
    fulfilmentUnitNumber: {
      type: String,
      required: [true, 'fulfilmentUnitNumber is required'],
      unique: true,
      trim: true,
      uppercase: true,
    },
    parentOrderId: {
      type: Schema.Types.ObjectId,
      ref: 'Order',
      required: [true, 'parentOrderId is required'],
      index: true,
    },
    partnerId: {
      type: Schema.Types.ObjectId,
      ref: 'Partner',
      required: [true, 'partnerId is required'],
      index: true,
    },
    deliveryMode: {
      type: String,
      enum: ['PLATFORM_MANAGED', 'PARTNER_MANAGED'],
      required: [true, 'deliveryMode is required'],
    },
    items: {
      type: [lineItemSchema],
      required: [true, 'Fulfilment unit items are required'],
      validate: [(val: unknown[]) => val.length > 0, 'Must contain at least one line item'],
    },
    subtotalPaise: {
      type: Number,
      required: [true, 'subtotalPaise is required'],
      min: [0, 'subtotalPaise cannot be negative'],
    },
    deliveryFeePaise: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'deliveryFeePaise cannot be negative'],
    },
    totalPaise: {
      type: Number,
      required: [true, 'totalPaise is required'],
      min: [0, 'totalPaise cannot be negative'],
    },
    fulfilmentStatus: {
      type: String,
      enum: Object.values(FulfilmentStatus),
      default: FulfilmentStatus.PENDING_ASSIGNMENT,
      index: true,
    },
    statusHistory: {
      type: [fulfilmentStatusHistorySchema],
      default: [],
    },
    reassignedFromPartnerId: {
      type: Schema.Types.ObjectId,
      ref: 'Partner',
      default: null,
    },
    reassignmentReason: {
      type: String,
      default: null,
      maxlength: [500, 'reassignmentReason cannot exceed 500 characters'],
    },
    reassignedAt: {
      type: Date,
      default: null,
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
  },
  {
    timestamps: true,
    collection: 'fulfilment_units',
    autoIndex: true,
  },
);

fulfilmentUnitSchema.index({ parentOrderId: 1, partnerId: 1 });
fulfilmentUnitSchema.index({ partnerId: 1, fulfilmentStatus: 1 });
fulfilmentUnitSchema.index({ fulfilmentStatus: 1, createdAt: -1 });

export const FulfilmentUnitModel: Model<IFulfilmentUnitDocument> =
  mongoose.models.FulfilmentUnit ||
  mongoose.model<IFulfilmentUnitDocument>('FulfilmentUnit', fulfilmentUnitSchema);
