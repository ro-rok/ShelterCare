import { Schema, models, model, type Model } from 'mongoose'

export interface DocumentUploadRateRecord {
  _id: string
  count: number
  expiresAt: Date
}

const DocumentUploadRateSchema = new Schema<DocumentUploadRateRecord>({
  _id: { type: String, required: true },
  count: { type: Number, required: true, default: 0 },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false })

const DocumentUploadRate: Model<DocumentUploadRateRecord> =
  (models.DocumentUploadRate as Model<DocumentUploadRateRecord>) ||
  model<DocumentUploadRateRecord>('DocumentUploadRate', DocumentUploadRateSchema)
export default DocumentUploadRate
