import { randomBytes } from 'node:crypto'
import mongoose from 'mongoose'
import { afterAll, inject } from 'vitest'

// Overwrite anything inherited from the shell: tests must not reach real services.
process.env.MONGODB_URI = inject('mongoUri')
process.env.MONGODB_DB = `sheltercare_${randomBytes(6).toString('hex')}_test`
process.env.JWT_SECRET = randomBytes(48).toString('base64url')
process.env.CRON_SECRET = randomBytes(24).toString('base64url')
for (const name of Object.keys(process.env)) {
  if (/^(TWILIO|WHATSAPP|CLOUDINARY|META|FACEBOOK|NOTIF|VERCEL|APP_ORIGIN|DEMO_MODE)/.test(name)) delete process.env[name]
}

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.db?.dropDatabase()
    await mongoose.disconnect()
  }
})
