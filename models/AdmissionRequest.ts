import { Schema, models, model, type Model } from 'mongoose'

export interface AdmissionRequestRecord {
  /** actor user id + client key. Scoping by actor prevents one account replaying another's key. */
  key: string
  actorId: string
  /** SHA-256 of the canonical, normalized admission request. */
  requestHash: string
  recordId: string
  /** The exact record representation committed for this key. */
  response: Record<string, unknown>
  createdAt: Date
}

const AdmissionRequestSchema = new Schema<AdmissionRequestRecord>({
  key: { type: String, required: true, unique: true },
  actorId: { type: String, required: true },
  requestHash: { type: String, required: true },
  recordId: { type: String, required: true },
  response: { type: Schema.Types.Mixed, required: true },
  createdAt: { type: Date, required: true, default: () => new Date() },
}, { versionKey: false, minimize: false })

AdmissionRequestSchema.index({ recordId: 1 })

// Idempotency records are evidence of what response was committed. The application never rewrites them.
const refuse = () => { throw new Error('Admission idempotency records are append-only') }
AdmissionRequestSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'], refuse)
AdmissionRequestSchema.pre(['deleteOne', 'deleteMany', 'findOneAndDelete'], refuse)
AdmissionRequestSchema.pre('save', function () { if (!this.isNew) refuse() })

const AdmissionRequest: Model<AdmissionRequestRecord> =
  (models.AdmissionRequest as Model<AdmissionRequestRecord>) || model<AdmissionRequestRecord>('AdmissionRequest', AdmissionRequestSchema)
export default AdmissionRequest
