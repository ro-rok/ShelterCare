import { cloudinary } from '../cloudinary'

export interface ProviderUploadInput {
  publicId: string
  buffer: Buffer
  mimeType: string
  resourceType: 'image' | 'raw'
  deliveryType?: 'authenticated'
}

export interface ProviderUploadResult {
  providerPublicId: string
  providerAssetId?: string
  existing?: boolean
  version?: number
}

export interface ProviderInspection {
  state: 'exists' | 'missing' | 'unknown'
  providerAssetId?: string
}

export interface DocumentProvider {
  upload(input: ProviderUploadInput): Promise<ProviderUploadResult>
  inspect(publicId: string, resourceType: 'image' | 'raw'): Promise<ProviderInspection>
  privateDownloadUrl(input: { publicId: string; resourceType: 'image' | 'raw'; extension: string; expiresAt: number }): string
  delete(publicId: string, resourceType: 'image' | 'raw'): Promise<'deleted' | 'not-found'>
}

interface CloudinaryErrorShape {
  message?: string
  http_code?: number
  name?: string
}

function cloudinaryError(error: unknown): Error & { definite?: boolean; failureClass?: string } {
  const shape = (error ?? {}) as CloudinaryErrorShape
  const failureClass = shape.http_code === 401 || shape.http_code === 403 ? 'provider-auth'
    : shape.http_code === 400 || shape.http_code === 404 ? 'provider-validation'
    : shape.http_code && shape.http_code >= 500 ? 'provider-5xx'
    : shape.name === 'TimeoutError' ? 'timeout'
    : 'network'
  const wrapped = new Error(shape.message || 'Cloudinary upload failed') as Error & { definite?: boolean; failureClass?: string }
  // 4xx responses are definite provider rejections before acceptance. Network/5xx/timeout
  // responses are ambiguous because the provider may already have accepted the bytes.
  wrapped.definite = failureClass === 'provider-auth' || failureClass === 'provider-validation'
  wrapped.failureClass = failureClass
  return wrapped
}

export const cloudinaryDocumentProvider: DocumentProvider = {
  async upload(input) {
    try {
      const result = await new Promise<Record<string, unknown>>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            public_id: input.publicId,
            overwrite: false,
            resource_type: input.resourceType,
            type: 'authenticated',
          },
          (error, value) => (value ? resolve(value as Record<string, unknown>) : reject(error ?? new Error('Upload failed'))),
        )
        stream.end(input.buffer)
      })
      return {
        providerPublicId: String(result.public_id ?? input.publicId),
        providerAssetId: typeof result.asset_id === 'string' ? result.asset_id : undefined,
        existing: result.existing === true,
        version: typeof result.version === 'number' ? result.version : undefined,
      }
    } catch (error) {
      throw cloudinaryError(error)
    }
  },

  async inspect(publicId, resourceType) {
    try {
      const result = await cloudinary.api.resource(publicId, { resource_type: resourceType, type: 'authenticated' }) as { asset_id?: string }
      return { state: 'exists', providerAssetId: result.asset_id }
    } catch (error) {
      const status = (error as { http_code?: number })?.http_code
      if (status === 404) return { state: 'missing' }
      return { state: 'unknown' }
    }
  },

  privateDownloadUrl({ publicId, resourceType, extension, expiresAt }) {
    return cloudinary.utils.private_download_url(publicId, extension, {
      resource_type: resourceType,
      type: 'authenticated',
      expires_at: expiresAt,
    })
  },

  async delete() {
    throw cloudinaryError(Object.assign(new Error('Cloudinary deletion is disabled until an owner-approved retention policy exists'), { http_code: 400 }))
  },
}

const fakeAssetKey = (publicId: string, resourceType: 'image' | 'raw') => `${resourceType}:${publicId}`

interface FakeAsset {
  input: ProviderUploadInput
  assetId: string
}

/** Deterministic in-memory provider used only by automated tests. */
export class FakeDocumentProvider implements DocumentProvider {
  assets = new Map<string, FakeAsset>()
  uploadCalls: ProviderUploadInput[] = []
  deleteCalls: string[] = []
  failureModes: Array<'definite' | 'ambiguous' | 'timeout'> = []

  reset() {
    this.assets.clear()
    this.uploadCalls = []
    this.deleteCalls = []
    this.failureModes = []
  }

  failNext(mode: 'definite' | 'ambiguous' | 'timeout') {
    this.failureModes.push(mode)
  }

  async upload(input: ProviderUploadInput): Promise<ProviderUploadResult> {
    this.uploadCalls.push({ ...input, buffer: Buffer.from(input.buffer) })
    const mode = this.failureModes.shift()
    if (mode === 'definite') {
      const error = new Error('definite fake provider rejection') as Error & { definite?: boolean; failureClass?: string }
      error.definite = true
      error.failureClass = 'provider-validation'
      throw error
    }
    if (mode === 'ambiguous' || mode === 'timeout') {
      // Timeout/ambiguous failures may or may not have accepted the upload. Ambiguous accepts it;
      // timeout leaves it absent so reconciliation can prove that distinction too.
      if (mode === 'ambiguous') this.assets.set(fakeAssetKey(input.publicId, input.resourceType), { input, assetId: `fake-${this.assets.size + 1}` })
      const error = new Error(`${mode} fake provider outcome`) as Error & { definite?: boolean; failureClass?: string }
      error.definite = false
      error.failureClass = mode === 'timeout' ? 'timeout' : 'network'
      throw error
    }
    const key = fakeAssetKey(input.publicId, input.resourceType)
    const existing = this.assets.get(key)
    if (existing) {
      // The map key is only an internal namespace; the returned identity must be the
      // provider public id exactly as Cloudinary would return it.
      return { providerPublicId: input.publicId, providerAssetId: existing.assetId, existing: true }
    }
    const assetId = `fake-${this.assets.size + 1}`
    this.assets.set(key, { input, assetId })
    return { providerPublicId: input.publicId, providerAssetId: assetId }
  }

  async inspect(publicId: string, resourceType: 'image' | 'raw'): Promise<ProviderInspection> {
    const asset = this.assets.get(fakeAssetKey(publicId, resourceType))
    return asset ? { state: 'exists', providerAssetId: asset.assetId } : { state: 'missing' }
  }

  privateDownloadUrl({ publicId, expiresAt }: { publicId: string; resourceType: 'image' | 'raw'; extension: string; expiresAt: number }): string {
    return `https://fake-cloudinary.test/download/${encodeURIComponent(publicId)}?expires=${expiresAt}`
  }

  async delete(publicId: string, resourceType: 'image' | 'raw'): Promise<'deleted' | 'not-found'> {
    this.deleteCalls.push(`${resourceType}:${publicId}`)
    return this.assets.delete(fakeAssetKey(publicId, resourceType)) ? 'deleted' : 'not-found'
  }
}

export const fakeDocumentProvider = new FakeDocumentProvider()

/** Fake storage is test-only. A stray DOCUMENT_PROVIDER=fake in production falls back to Cloudinary, never to mocks. */
export function getDocumentProvider(): DocumentProvider {
  if (process.env.DOCUMENT_PROVIDER === 'fake' && process.env.NODE_ENV === 'test') return fakeDocumentProvider
  return cloudinaryDocumentProvider
}
