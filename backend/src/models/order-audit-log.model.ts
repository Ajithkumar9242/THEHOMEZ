import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';

export type OrderAuditAction =
  | 'ORDER_CANCELLED'
  | 'PARTNER_REASSIGNED'
  | 'FULFILMENT_STATUS_UPDATED'
  | 'ORDER_STATUS_UPDATED'
  | 'PAYMENT_STATUS_UPDATED';

export interface IOrderAuditLogDocument extends Document {
  orderId: Types.ObjectId;
  fulfilmentUnitId?: Types.ObjectId | null;
  action: OrderAuditAction;
  actorId: Types.ObjectId;
  actorEmail: string;
  actorRole: string;
  reason: string;
  previousState: Record<string, unknown>;
  newState: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
}

const orderAuditLogSchema = new Schema<IOrderAuditLogDocument>(
  {
    orderId: {
      type: Schema.Types.ObjectId,
      ref: 'Order',
      required: [true, 'orderId is required'],
      index: true,
    },
    fulfilmentUnitId: {
      type: Schema.Types.ObjectId,
      ref: 'FulfilmentUnit',
      default: null,
      index: true,
    },
    action: {
      type: String,
      required: [true, 'action is required'],
      enum: [
        'ORDER_CANCELLED',
        'PARTNER_REASSIGNED',
        'FULFILMENT_STATUS_UPDATED',
        'ORDER_STATUS_UPDATED',
        'PAYMENT_STATUS_UPDATED',
      ],
      index: true,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'actorId is required'],
      index: true,
    },
    actorEmail: {
      type: String,
      required: [true, 'actorEmail is required'],
      trim: true,
    },
    actorRole: {
      type: String,
      required: [true, 'actorRole is required'],
      trim: true,
    },
    reason: {
      type: String,
      required: [true, 'reason is required'],
      trim: true,
      maxlength: [500, 'reason cannot exceed 500 characters'],
    },
    previousState: {
      type: Schema.Types.Mixed,
      required: [true, 'previousState is required'],
    },
    newState: {
      type: Schema.Types.Mixed,
      required: [true, 'newState is required'],
    },
    ipAddress: {
      type: String,
      default: null,
    },
    userAgent: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'order_audit_logs',
    autoIndex: true,
  },
);

orderAuditLogSchema.index({ orderId: 1, createdAt: -1 });
orderAuditLogSchema.index({ actorId: 1, createdAt: -1 });

export const OrderAuditLogModel: Model<IOrderAuditLogDocument> =
  mongoose.models.OrderAuditLog ||
  mongoose.model<IOrderAuditLogDocument>('OrderAuditLog', orderAuditLogSchema);
