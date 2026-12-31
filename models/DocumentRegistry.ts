import { Schema, models, model, type Model } from 'mongoose'

export const DOCUMENT_STATES = ['pending-upload', 'available', 'detached', 'failed', 'cleanup-pending'] as const
export type DocumentState = typeof DOCUMENT_STATES[number]

export interface RegisteredDocumentRecord {
  documentId: string
  uploadKey: string
  requestHash: string
  caseId?: string
  recordId?: string
  episodeIds?: string[]
  field?: string
  kind: 'image' | 'pdf'
  provider: 'cloudinary'
  providerPublicId: string
  providerAssetId?: string
  resourceType: 'image' | 'raw'
  deliveryType: 'authenticated'
  sha256: string
  bytes: number
  mimeType: string
  extension: string
  originalFilename?: string
  uploadedBy: { userId: string; name: string; role: string }
  uploadedAt: Date
  attachedAt?: Date
  detachedAt?: Date
  detachedBy?: { userId: string; name: string }
  detachReason?: string
  orphanedAt?: Date
  deletedAt?: Date
  state: DocumentState
  providerState: 'not-contacted' | 'uncertain' | 'confirmed'
  uploadLeaseOwner?: string
  uploadLeaseId?: string
  uploadLeaseExpiresAt?: Date
  failureClass?: string
  finalizationErrorClass?: string
  legacy?: { sourceUrl?: string; migrationStatus?: string }
  version: number
  createdAt: Date
  updatedAt: Date
}

const ActorSchema = new Schema({
  userId: { type: String, required: true },
  name: { type: String, required: true },
  role: { type: String, required: true },
}, { _id: false })

const DocumentRegistrySchema = new Schema<RegisteredDocumentRecord>({
  documentId: { type: String, required: true, unique: true },
  uploadKey: { type: String, required: true, unique: true },
  requestHash: { type: String, required: true },
  caseId: String,
  recordId: String,
  episodeIds: { type: [String], default: undefined },
  field: String,
  kind: { type: String, enum: ['image', 'pdf'], required: true },
  provider: { type: String, enum: ['cloudinary'], required: true, default: 'cloudinary' },
  providerPublicId: { type: String, required: true },
  providerAssetId: String,
  resourceType: { type: String, enum: ['image', 'raw'], required: true },
  deliveryType: { type: String, enum: ['authenticated'], required: true, default: 'authenticated' },
  sha256: { type: String, required: true },
  bytes: { type: Number, required: true, min: 1 },
  mimeType: { type: String, required: true },
  extension: { type: String, required: true },
  originalFilename: String,
  uploadedBy: { type: ActorSchema, required: true },
  uploadedAt: { type: Date, required: true, default: () => new Date() },
  attachedAt: Date,
  detachedAt: Date,
  detachedBy: { type: { userId: String, name: String }, _id: false, default: undefined },
  detachReason: String,
  orphanedAt: Date,
  deletedAt: Date,
  state: { type: String, enum: DOCUMENT_STATES, required: true, default: 'pending-upload' },
  providerState: { type: String, enum: ['not-contacted', 'uncertain', 'confirmed'], required: true, default: 'not-contacted' },
  uploadLeaseOwner: String,
  uploadLeaseId: String,
  uploadLeaseExpiresAt: Date,
  failureClass: String,
  finalizationErrorClass: String,
  legacy: { type: { sourceUrl: String, migrationStatus: String }, _id: false, default: undefined },
  version: { type: Number, required: true, default: 0 },
}, { timestamps: true, minimize: false })

DocumentRegistrySchema.index(
  { provider: 1, providerPublicId: 1, resourceType: 1 },
  { unique: true, partialFilterExpression: { providerPublicId: { $exists: true } } },
)
DocumentRegistrySchema.index({ recordId: 1, field: 1 })
DocumentRegistrySchema.index({ episodeIds: 1 })
DocumentRegistrySchema.index({ caseId: 1 })
DocumentRegistrySchema.index({ state: 1, orphanedAt: 1 })
DocumentRegistrySchema.index({ state: 1, updatedAt: 1 })
DocumentRegistrySchema.index({ state: 1, uploadedAt: 1 })
DocumentRegistrySchema.index({ sha256: 1 })

const RegisteredDocument: Model<RegisteredDocumentRecord> =
  (models.RegisteredDocument as Model<RegisteredDocumentRecord>) ||
  model<RegisteredDocumentRecord>('RegisteredDocument', DocumentRegistrySchema, 'documents')
export default RegisteredDocument
