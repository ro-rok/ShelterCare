import { describe, expect, it, vi } from 'vitest'
import { assertStorageConfigured } from '@/lib/uploads/files'

describe('storage configuration failure behavior', () => {
  it('fails closed when Cloudinary configuration is absent and accepts complete configuration', () => {
    for (const name of ['CLOUDINARY_URL', 'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) vi.stubEnv(name, '')
    expect(() => assertStorageConfigured()).toThrowError(expect.objectContaining({ code: 'NOT_CONFIGURED' }))
    vi.stubEnv('CLOUDINARY_CLOUD_NAME', 'synthetic')
    vi.stubEnv('CLOUDINARY_API_KEY', 'synthetic')
    vi.stubEnv('CLOUDINARY_API_SECRET', 'synthetic')
    expect(() => assertStorageConfigured()).not.toThrow()
    vi.unstubAllEnvs()
  })
})
