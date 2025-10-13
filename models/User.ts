import mongoose, { Schema, models, model } from 'mongoose'
import bcrypt from 'bcryptjs'

export type Designation = 'doctor' | 'paravet'

export interface UserDocument extends mongoose.Document {
  name: string
  email: string
  password: string // bcrypt hash
  designation: Designation
  is_admin: boolean
  createdAt: Date
  updatedAt: Date
  comparePassword(candidate: string): Promise<boolean>
}

const UserSchema = new Schema<UserDocument>({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  designation: { type: String, enum: ['doctor','paravet'], required: true },
  is_admin: { type: Boolean, default: false },
}, { timestamps: true })

UserSchema.pre('save', async function(next) {
  const user = this as UserDocument
  if (!user.isModified('password')) return next()
  const salt = await bcrypt.genSalt(10)
  user.password = await bcrypt.hash(user.password, salt)
  next()
})

UserSchema.methods.comparePassword = async function(candidate: string) {
  return bcrypt.compare(candidate, this.password)
}

// Validation: only doctors can be admins
UserSchema.pre('validate', function(next) {
  const user = this as UserDocument
  if (user.is_admin && user.designation !== 'doctor') {
    return next(new Error('Only doctors can be admins'))
  }
  next()
})

export default models.User || model<UserDocument>('User', UserSchema)





