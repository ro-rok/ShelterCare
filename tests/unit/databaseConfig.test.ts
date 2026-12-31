import { describe, expect, it, vi } from 'vitest'
import { connectDB } from '@/lib/db'

describe('database configuration failure behavior', () => {
  it('fails closed without a fallback when MONGODB_URI is absent', async () => {
    vi.stubEnv('MONGODB_URI', '')
    await expect(connectDB()).rejects.toMatchObject({ code: 'DATABASE_UNAVAILABLE' })
    vi.unstubAllEnvs()
  })
})
