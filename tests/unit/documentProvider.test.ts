import { describe, expect, it, vi } from 'vitest'
import { cloudinaryDocumentProvider, fakeDocumentProvider, getDocumentProvider } from '@/lib/documents/provider'
import { cloudinary } from '@/lib/cloudinary'

describe('document provider selection', () => {
  it('uses the fake provider only in tests and never in production', () => {
    vi.stubEnv('DOCUMENT_PROVIDER', 'fake')
    vi.stubEnv('NODE_ENV', 'test')
    expect(getDocumentProvider()).toBe(fakeDocumentProvider)
    vi.stubEnv('NODE_ENV', 'production')
    expect(getDocumentProvider()).toBe(cloudinaryDocumentProvider)
    vi.unstubAllEnvs()
  })

  it('keeps destructive Cloudinary deletion disabled at the provider boundary', async () => {
    await expect(cloudinaryDocumentProvider.delete('sheltercare/synthetic', 'image')).rejects.toMatchObject({ definite: true, failureClass: 'provider-validation' })
  })

  it('uses Cloudinary private-download URLs with an expiry rather than non-expiring delivery signatures', () => {
    cloudinary.config({ cloud_name: 'synthetic-cloud', api_key: 'synthetic-key', api_secret: 'synthetic-secret', secure: true })
    const expiresAt = Math.floor(Date.now() / 1000) + 60
    const url = cloudinaryDocumentProvider.privateDownloadUrl({ publicId: 'sheltercare/synthetic', resourceType: 'image', extension: 'jpg', expiresAt })
    const parsed = new URL(url)
    expect(parsed.origin).toBe('https://api.cloudinary.com')
    expect(parsed.pathname).toBe('/v1_1/synthetic-cloud/image/download')
    expect(parsed.searchParams.get('public_id')).toBe('sheltercare/synthetic')
    expect(parsed.searchParams.get('type')).toBe('authenticated')
    expect(parsed.searchParams.get('expires_at')).toBe(String(expiresAt))
    expect(parsed.searchParams.get('signature')).toBeTruthy()
    expect(url).not.toContain('res.cloudinary.com')

    const pdf = new URL(cloudinaryDocumentProvider.privateDownloadUrl({ publicId: 'sheltercare/synthetic.pdf', resourceType: 'raw', extension: 'pdf', expiresAt }))
    expect(pdf.pathname).toBe('/v1_1/synthetic-cloud/raw/download')
    expect(pdf.searchParams.get('public_id')).toBe('sheltercare/synthetic.pdf')
    expect(pdf.searchParams.get('format')).toBe('pdf')
  })

})
