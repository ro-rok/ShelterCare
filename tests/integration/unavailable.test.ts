import { describe, expect, it, vi } from 'vitest'
import { GET as pending } from '@/app/api/dogs/pending-treatments/route'
import { GET as list } from '@/app/api/dogs/route'
import { GET as stats } from '@/app/api/dogs/stats/route'
import { createSession } from '@/lib/security/session'
import { call, makeUser } from '../helpers'
import mongoose from 'mongoose'

describe('database failure', () => {
  it('is reported as a failure and never replaced with invented records', async () => {
    const user = await makeUser('doctor')
    const token = await createSession({ _id: user.id })
    await mongoose.disconnect()
    ;(globalThis as { _shelterMongoose?: { promise: unknown } })._shelterMongoose!.promise = null
    vi.spyOn(console, 'error').mockImplementation(() => {})

    for (const uri of ['mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=500', '']) {
      const previous = process.env.MONGODB_URI
      process.env.MONGODB_URI = uri
      for (const handler of [list, stats, pending]) {
        const result = await call(handler, { as: token })
        expect(result.status).toBe(503)
        expect(result.json).toEqual({ message: expect.any(String), code: 'DATABASE_UNAVAILABLE' })
      }
      process.env.MONGODB_URI = previous
    }
  })
})
