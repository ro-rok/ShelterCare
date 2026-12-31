import { newIdempotencyKey, redirectToLogin } from './api'

export type DocumentUploadField =
  | 'photos'
  | 'prescriptionImages'
  | 'prescriptionPdfs'
  | 'bloodTest.reports'
  | 'gpsPickupLocationPhoto'
  | 'gpsDropLocationPhoto'

export interface UploadedDocument {
  reference: string
  documentId: string
  mimeType: string
  originalFilename?: string
}

async function uploadKey(file: File, field: DocumentUploadField): Promise<{ key: string; storageKey?: string }> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    const fingerprint = Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 32)
    const storageKey = `sheltercare-upload-key:${fingerprint}:${field}:${file.name}`
    const existing = window.sessionStorage.getItem(storageKey)
    if (existing) return { key: existing, storageKey }
    const key = newIdempotencyKey()
    window.sessionStorage.setItem(storageKey, key)
    return { key, storageKey }
  } catch {
    return { key: newIdempotencyKey() }
  }
}

/** Uploads exactly one validated file through the central document endpoint. */
export async function uploadDocumentFile(file: File, field: DocumentUploadField): Promise<UploadedDocument> {
  const form = new FormData()
  form.append('file', file)
  form.append('field', field)
  const upload = await uploadKey(file, field)
  const key = upload.key
  const res = await fetch('/api/documents', {
    method: 'POST',
    body: form,
    headers: { 'Idempotency-Key': key.slice(0, 100) },
  })
  if (res.status === 401) redirectToLogin()
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.message || 'Upload failed')
  if (!json.document?.reference) throw new Error('Upload response could not be confirmed. Retry the same file.')
  if (upload.storageKey) {
    try { window.sessionStorage.removeItem(upload.storageKey) } catch {}
  }
  return json.document
}
