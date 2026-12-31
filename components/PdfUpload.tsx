'use client'
import { useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { uploadDocumentFile } from '@/lib/client/documents'

export default function PdfUpload({ onUploaded, label = 'Upload PDF', field = 'bloodTest.reports' }: { onUploaded: (r: { url: string, filename: string, uploadedAt: string }) => void, label?: string, field?: 'bloodTest.reports' | 'prescriptionPdfs' }) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [loading, setLoading] = useState(false)

  const onPick = () => inputRef.current?.click()

  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.type !== 'application/pdf') {
      toast.error('Only PDF allowed')
      return
    }
    if (file.size > 3 * 1024 * 1024) {
      toast.error('File is too large (max 3MB)')
      return
    }
    setLoading(true)
    try {
      const document = await uploadDocumentFile(file, field)
      onUploaded({ url: document.reference, filename: document.originalFilename || file.name, uploadedAt: new Date().toISOString() })
      toast.success('Uploaded')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Upload failed')
    } finally {
      setLoading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div>
      <input ref={inputRef} onChange={onChange} type="file" accept="application/pdf" className="hidden" />
      <button type="button" onClick={onPick} disabled={loading} className="rounded-md border px-3 py-2 text-sm border-gray-200 dark:border-gray-800">
        {loading ? 'Uploading...' : label}
      </button>
    </div>
  )
}
