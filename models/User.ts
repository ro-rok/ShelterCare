import mongoose, { Schema, models, model, type Model } from 'mongoose'
import { hashPassword } from '@/lib/security/password'
import type { Designation } from '@/lib/domain/policy'

export type { Designation }

export interface UserDocument extends mongoose.Document {
  name: string
  email: string
  password: string // bcrypt hash, never selected by default
  designation: Designation
  is_admin: boolean
  /** Bumped on credential or access changes; sessions from older values stop working. */
  authVersion?: number
  disabledAt?: Date | null
  /** Optional individually configured operational-notification destination; never selected by default. */
  notificationDestination?: string
  notificationsEnabled?: boolean
  createdAt: Date
  updatedAt: Date
}

const UserSchema = new Schema<UserDocument>({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, select: false },
  designation: { type: String, enum: ['doctor','paravet'], required: true },
  is_admin: { type: Boolean, default: false },
  authVersion: { type: Number, default: 0 },
  disabledAt: { type: Date, default: null },
  notificationDestination: { type: String, select: false, match: /^\+?[0-9][0-9 -]{5,30}$/ },
  notificationsEnabled: { type: Boolean, default: true },
}, { timestamps: true })

// insertMany and update queries bypass these hooks: create users with `create` or `save`,
// and hash explicitly when updating a password.
UserSchema.pre('save', async function () {
  if (this.isModified('password')) this.password = await hashPassword(this.password)
})

// Validation: only doctors can be admins
UserSchema.pre('validate', function () {
  if (this.is_admin && this.designation !== 'doctor') throw new Error('Only doctors can be admins')
})

const User: Model<UserDocument> = (models.User as Model<UserDocument>) || model<UserDocument>('User', UserSchema)
export default User
