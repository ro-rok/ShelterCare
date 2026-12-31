import { Schema, models, model, type Model } from 'mongoose'

export interface SessionRecord {
  _id: string
  userId: string
  authVersion: number
  expiresAt: Date
}

const SessionSchema = new Schema<SessionRecord>({
  _id: { type: String, required: true },
  userId: { type: String, required: true, index: true },
  authVersion: { type: Number, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false })

const Session: Model<SessionRecord> = (models.Session as Model<SessionRecord>) || model<SessionRecord>('Session', SessionSchema)
export default Session
