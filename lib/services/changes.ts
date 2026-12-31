import { ApiError } from '../api/errors'
import { sameValue } from '../domain/compare'
import { PERSONAL_DATA_FIELDS } from '../domain/fields'
import type { CaseData } from './caseState'
import { documentIdFromReference, isDocumentReference } from '../documents/references'

export const changedFields = (current: CaseData, patch: CaseData) =>
  Object.keys(patch).filter(field => !sameValue(current[field], patch[field]))

function mediaUrls(doc: CaseData): string[] {
  return [
    ...(doc.photos ?? []),
    ...(doc.prescriptionImages ?? []),
    ...(doc.prescriptionPdfs ?? []),
    doc.gpsPickupLocationPhoto,
    doc.gpsDropLocationPhoto,
    ...(doc.bloodTest?.reports ?? []).map((report: CaseData) => report.url),
  ].filter(Boolean)
}

/**
 * New references must be opaque registered document references. Legacy HTTPS Cloudinary
 * links already stored on a record remain readable and may be preserved unchanged, but
 * they are no longer accepted as new document references.
 */
export function assertMediaUrls(current: CaseData, patch: CaseData): void {
  const known = new Set(mediaUrls(current))
  for (const link of mediaUrls(patch)) {
    if (known.has(link)) continue
    if (isDocumentReference(link) && documentIdFromReference(link)) continue
    throw new ApiError(400, 'VALIDATION', 'Files must be uploaded through ShelterCare documents')
  }
}

/** The server, not the client, dates each report. */
export function stampReports(current: CaseData, patch: CaseData): CaseData {
  if (!patch.bloodTest) return patch
  const existing = new Map<string, CaseData>((current.bloodTest?.reports ?? []).map((r: CaseData) => [r.url, r]))
  const reports = (patch.bloodTest.reports ?? []).map((report: CaseData) => ({
    url: report.url,
    filename: report.filename,
    uploadedAt: existing.get(report.url)?.uploadedAt ?? new Date(),
  }))
  const bloodTest = { ...patch.bloodTest, reports }
  if (bloodTest.lastReportDate === null) delete bloodTest.lastReportDate
  return { ...patch, bloodTest }
}

/** Before and after values for an audit event; contact details are noted, not copied. */
export function auditChanges(current: CaseData, patch: CaseData, fields: string[]) {
  return Object.fromEntries(
    fields.map(field => [
      field,
      PERSONAL_DATA_FIELDS.includes(field)
        ? { changed: true, redacted: true }
        : { before: current[field] ?? null, after: patch[field] ?? null },
    ]),
  )
}

/** null clears a field; everything else is set. */
export function toUpdate(patch: CaseData, fields: string[]) {
  const $set: CaseData = {}
  const $unset: CaseData = {}
  for (const field of fields) {
    if (patch[field] === null) $unset[field] = 1
    else $set[field] = patch[field]
  }
  return { ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}) }
}
