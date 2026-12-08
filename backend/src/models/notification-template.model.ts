import mongoose, { Schema, type Document, type Model, type Types } from 'mongoose';
import type { NotificationChannel } from '@thehomez/shared-types';

export interface INotificationTemplateDocument extends Document {
  code: string;
  eventCode: string;
  name: string;
  channel: NotificationChannel;
  subject?: string;
  body: string;
  variables: string[];
  providerTemplateId?: string;
  isActive: boolean;
  version: number;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const notificationTemplateSchema = new Schema<INotificationTemplateDocument>(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9_]{3,64}$/, 'Template code must be 3-64 uppercase alphanumeric or underscore characters'],
    },
    eventCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9_]{3,64}$/, 'Event code must be 3-64 uppercase alphanumeric or underscore characters'],
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    channel: {
      type: String,
      required: true,
      enum: ['SMS', 'EMAIL', 'PUSH'],
    },
    subject: {
      type: String,
      trim: true,
      maxlength: 200,
      default: undefined,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 4000,
    },
    variables: {
      type: [String],
      default: [],
    },
    providerTemplateId: {
      type: String,
      trim: true,
      maxlength: 128,
      default: undefined,
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
    version: {
      type: Number,
      required: true,
      default: 1,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'notification_templates',
    autoIndex: true,
  },
);

notificationTemplateSchema.index({ code: 1 }, { unique: true, name: 'unique_notification_template_code' });
notificationTemplateSchema.index({ channel: 1, isActive: 1 }, { name: 'channel_isActive_idx' });
notificationTemplateSchema.index({ eventCode: 1, channel: 1 }, { name: 'eventCode_channel_idx' });

export const NotificationTemplateModel: Model<INotificationTemplateDocument> =
  mongoose.models.NotificationTemplate ||
  mongoose.model<INotificationTemplateDocument>('NotificationTemplate', notificationTemplateSchema);
