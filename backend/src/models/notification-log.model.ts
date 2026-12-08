import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { NotificationChannel, NotificationDeliveryStatus } from '@thehomez/shared-types';

export interface INotificationLogDocument extends Document {
  templateCode?: string;
  eventCode: string;
  channel: NotificationChannel;
  provider: string;
  status: NotificationDeliveryStatus;
  recipientMasked: string;
  providerMessageId?: string;
  errorCode?: string;
  errorMessage?: string;
  timestamp: Date;
  createdAt: Date;
}

const notificationLogSchema = new Schema<INotificationLogDocument>(
  {
    templateCode: {
      type: String,
      trim: true,
      uppercase: true,
      default: undefined,
    },
    eventCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    channel: {
      type: String,
      required: true,
      enum: ['SMS', 'EMAIL', 'PUSH'],
    },
    provider: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
    },
    status: {
      type: String,
      required: true,
      enum: ['SENT', 'FAILED', 'SKIPPED', 'STUBBED'],
    },
    recipientMasked: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    providerMessageId: {
      type: String,
      trim: true,
      maxlength: 128,
      default: undefined,
    },
    errorCode: {
      type: String,
      trim: true,
      maxlength: 64,
      default: undefined,
    },
    errorMessage: {
      type: String,
      trim: true,
      maxlength: 500,
      default: undefined,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'notification_logs',
    autoIndex: true,
  },
);

notificationLogSchema.index({ timestamp: -1, _id: -1 }, { name: 'timestamp_desc_idx' });
notificationLogSchema.index({ channel: 1, status: 1, timestamp: -1 }, { name: 'channel_status_ts_idx' });

export const NotificationLogModel: Model<INotificationLogDocument> =
  mongoose.models.NotificationLog ||
  mongoose.model<INotificationLogDocument>('NotificationLog', notificationLogSchema);
