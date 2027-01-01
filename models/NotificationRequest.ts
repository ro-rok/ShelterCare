import { Schema, models, model, type Model } from 'mongoose'

export interface NotificationRequestRecord {
  _id: string
  requestHash: string
  recipientIds: string[]
  createdAt: Date
  updatedAt: Date
}

const NotificationRequestSchema = new Schema<NotificationRequestRecord>({
  _id: { type: String, required: true },
  requestHash: { type: String, required: true },
  recipientIds: { type: [String], required: true },
}, { timestamps: true, minimize: false })

const NotificationRequest: Model<NotificationRequestRecord> =
  (models.NotificationRequest as Model<NotificationRequestRecord>) ||
  model<NotificationRequestRecord>('NotificationRequest', NotificationRequestSchema, 'notificationrequests')
export default NotificationRequest
