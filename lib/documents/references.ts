export const DOCUMENT_REFERENCE_PREFIX = 'doc:'
const DOCUMENT_ID = /^[a-f0-9]{32}$/

export function isDocumentReference(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(DOCUMENT_REFERENCE_PREFIX)
}

export function documentIdFromReference(value: unknown): string | null {
  if (!isDocumentReference(value)) return null
  const id = value.slice(DOCUMENT_REFERENCE_PREFIX.length)
  return DOCUMENT_ID.test(id) ? id : null
}

export function documentReference(documentId: string): string {
  return `${DOCUMENT_REFERENCE_PREFIX}${documentId}`
}

/** Browser rendering URL. Legacy absolute URLs are returned unchanged; registered documents go through authorization. */
export function documentContentPath(value: string): string {
  const id = documentIdFromReference(value)
  return id ? `/api/documents/${id}/content` : value
}
