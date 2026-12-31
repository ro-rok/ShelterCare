import { Schema, models, model, type Model } from 'mongoose'

export const NOTIFICATION_STATUSES = ['pending', 'claimed', 'retryable', 'simulated', 'sent', 'failed', 'cancelled', 'uncertain'] as const
export type NotificationStatus = typeof NOTIFICATION_STATUSES[number]

export interface NotificationAttempt {
  at: Date
  outcome: 'success' | 'retryable' | 'permanent' | 'ambiguous' | 'cancelled' | 'ineligible'
  errorClass?: string
  workerId?: string
}

export interface NotificationJobRecord {
  jobKey: string
  idempotencyKey: string
  type: 'operational-alert' | 'manual-notification'
  category: 'high-severity' | 'blood-test' | 'manual'
  caseId?: string
  recordId?: string
  scheduledFor: Date
  nextAttemptAt: Date
  recipients: Array<{ userId: string; name: string; destinationHash: string; sharedDestination: boolean }>
  payload: { message: string; simulatedOutcome?: string }
  payloadHash: string
  status: NotificationStatus
  attempts: number
  maxAttempts: number
  leaseOwner?: string
  leaseId?: string
  leaseExpiresAt?: Date
  claimedAt?: Date
  deliveryStartedAt?: Date
  lastErrorClass?: string
  provider: 'simulated'
  providerMessageId?: string
  attemptHistory: NotificationAttempt[]
  cancelledAt?: Date
  cancelledBy?: { userId: string; name: string }
  cancellationReason?: string
  createdAt: Date
  updatedAt: Date
}

const RecipientSchema = new Schema({
  userId: { type: String, required: true },
  name: { type: String, required: true },
  destinationHash: { type: String, required: true },
  sharedDestination: { type: Boolean, required: true, default: false },
}, { _id: false })

const AttemptSchema = new Schema<NotificationAttempt>({
  at: { type: Date, required: true, default: () => new Date() },
  outcome: { type: String, enum: ['success', 'retryable', 'permanent', 'ambiguous', 'cancelled', 'ineligible'], required: true },
  errorClass: String,
  workerId: String,
}, { _id: false })

const NotificationJobSchema = new Schema<NotificationJobRecord>({
  jobKey: { type: String, required: true, unique: true },
  idempotencyKey: { type: String, required: true, unique: true },
  type: { type: String, enum: ['operational-alert', 'manual-notification'], required: true },
  category: { type: String, enum: ['high-severity', 'blood-test', 'manual'], required: true },
  caseId: String,
  recordId: String,
  scheduledFor: { type: Date, required: true },
  nextAttemptAt: { type: Date, required: true },
  recipients: { type: [RecipientSchema], required: true, validate: (value: unknown[]) => value.length === 1 },
  payload: {
    message: { type: String, required: true },
    simulatedOutcome: String,
  },
  payloadHash: { type: String, required: true },
  status: { type: String, enum: NOTIFICATION_STATUSES, required: true, default: 'pending' },
  attempts: { type: Number, required: true, default: 0, min: 0 },
  maxAttempts: { type: Number, required: true, default: 5, min: 1, max: 10 },
  leaseOwner: String,
  leaseId: String,
  leaseExpiresAt: Date,
  claimedAt: Date,
  deliveryStartedAt: Date,
  lastErrorClass: String,
  provider: { type: String, enum: ['simulated'], required: true, default: 'simulated' },
  providerMessageId: String,
  attemptHistory: { type: [AttemptSchema], default: [] },
  cancelledAt: Date,
  cancelledBy: { type: { userId: String, name: String }, _id: false, default: undefined },
  cancellationReason: String,
}, { timestamps: true, minimize: false })

NotificationJobSchema.index({ status: 1, nextAttemptAt: 1 })
NotificationJobSchema.index({ leaseExpiresAt: 1 })
NotificationJobSchema.index({ caseId: 1, createdAt: -1 })
NotificationJobSchema.index({ 'recipients.userId': 1, createdAt: -1 })
NotificationJobSchema.index({ createdAt: -1, _id: -1 })

const NotificationJob: Model<NotificationJobRecord> =
  (models.NotificationJob as Model<NotificationJobRecord>) ||
  model<NotificationJobRecord>('NotificationJob', NotificationJobSchema)
export default NotificationJob
