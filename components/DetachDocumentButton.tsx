'use client'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { request } from '@/lib/client/api'
import { productionDataAdapter } from '@/lib/client/productionAdapter'
import { documentIdFromReference, isDocumentReference } from '@/lib/documents/references'
import type { DocumentUploadField } from '@/lib/client/documents'
import type { DogDocument } from '@/models/Dog'

interface Props {
  reference: string
  field: DocumentUploadField
  recordId: string
  caseVersion: number
  attached: boolean
  onDetached: (serverDetached: boolean, refreshed?: DogDocument) => void
}

/** Explicit audited detachment for attached documents; unassociated new uploads are just removed from the unsaved form. */
export default function DetachDocumentButton({ reference, field, recordId, caseVersion, attached, onDetached }: Props) {
  const [busy, setBusy] = useState(false)

  const detach = async () => {
    if (!attached) {
      onDetached(false)
      return
    }
    const reason = prompt('Reason for detaching this document (required)')
    if (!reason || reason.trim().length < 5) return
    if (prompt('Type DETACH to confirm') !== 'DETACH') return
    setBusy(true)
    try {
      if (isDocumentReference(reference)) {
        const documentId = documentIdFromReference(reference)
        if (!documentId) throw new Error('Invalid document reference')
        const metadata = await request<{ document: { version: number } }>(`/api/documents/${documentId}`)
        await request(`/api/documents/${documentId}/detach`, {
          method: 'POST',
          body: { expectedVersion: metadata.document.version, reason: reason.trim(), confirmation: 'DETACH' },
        })
      } else {
        await request(`/api/dogs/${recordId}/documents/detach-legacy`, {
          method: 'POST',
          body: { expectedVersion: caseVersion, field, url: reference, reason: reason.trim(), confirmation: 'DETACH' },
        })
      }
      let refreshed: DogDocument | undefined
      try {
        refreshed = await productionDataAdapter.getCase(recordId)
      } catch {
        refreshed = undefined
      }
      toast.success('Document detached')
      onDetached(true, refreshed)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Detach failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button type="button" disabled={busy} onClick={detach} className="text-xs text-red-600 hover:underline mt-1 disabled:opacity-50">
      {busy ? 'Detaching…' : attached ? 'Detach' : 'Remove'}
    </button>
  )
}
