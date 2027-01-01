import { Schema, models, model, type Model } from 'mongoose'

export interface LoginAttemptRecord {
  _id: string
  count: number
  expiresAt: Date
}

const LoginAttemptSchema = new Schema<LoginAttemptRecord>({
  _id: { type: String, required: true },
  count: { type: Number, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false })

const LoginAttempt: Model<LoginAttemptRecord> =
  (models.LoginAttempt as Model<LoginAttemptRecord>) || model<LoginAttemptRecord>('LoginAttempt', LoginAttemptSchema)
export default LoginAttempt
