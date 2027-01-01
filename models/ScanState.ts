import { Schema, models, model, type Model } from 'mongoose'

/**
 * Durable cursor for resumable operational scans. A scan invocation makes bounded
 * progress through the keyspace and persists where it stopped, so no case can be
 * starved indefinitely when the active population exceeds one invocation's work budget.
 */
export interface ScanStateRecord {
  _id: string
  cursor?: string | null
  passStartedAt?: Date
  updatedAt: Date
}

const ScanStateSchema = new Schema<ScanStateRecord>({
  _id: String,
  cursor: { type: String, default: null },
  passStartedAt: Date,
  updatedAt: { type: Date, default: () => new Date() },
}, { versionKey: false })

const ScanState: Model<ScanStateRecord> =
  (models.ScanState as Model<ScanStateRecord>) || model<ScanStateRecord>('ScanState', ScanStateSchema)
export default ScanState
