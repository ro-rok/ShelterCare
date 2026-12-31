import { Schema, models, model, type Model } from 'mongoose'

export interface AuditEventRecord {
  recordType: 'case' | 'staff' | 'security' | 'document' | 'notification'
  recordId: string
  caseId?: string
  operation: string
  actor: { userId: string, name: string, role: string }
  at: Date
  requestId?: string
  reason?: string
  changes?: Record<string, unknown>
}

const AuditEventSchema = new Schema<AuditEventRecord>({
  recordType: { type: String, enum: ['case', 'staff', 'security', 'document', 'notification'], required: true },
  recordId: { type: String, required: true },
  caseId: String,
  operation: { type: String, required: true },
  actor: {
    userId: { type: String, required: true },
    name: { type: String, required: true },
    role: { type: String, required: true },
  },
  at: { type: Date, required: true, default: () => new Date() },
  requestId: String,
  reason: String,
  changes: Schema.Types.Mixed,
}, { versionKey: false, minimize: false })

AuditEventSchema.index({ recordId: 1, at: -1, _id: -1 })
AuditEventSchema.index({ caseId: 1, at: -1, _id: -1 })
AuditEventSchema.index({ recordType: 1, at: -1, _id: -1 })

// Append-only from the application's side. Database administrators can still alter the
// collection; restrict that with database roles.
const refuse = () => { throw new Error('Audit events are append-only') }
AuditEventSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'], refuse)
AuditEventSchema.pre(['deleteOne', 'deleteMany', 'findOneAndDelete'], refuse)
AuditEventSchema.pre('save', function () { if (!this.isNew) refuse() })

const AuditEvent: Model<AuditEventRecord> =
  (models.AuditEvent as Model<AuditEventRecord>) || model<AuditEventRecord>('AuditEvent', AuditEventSchema)
export default AuditEvent
