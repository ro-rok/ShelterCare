'use client'
import { useRef, useState } from 'react'
import toast from 'react-hot-toast'

export default function PdfUpload({ onUploaded, label = 'Upload PDF' }: { onUploaded: (r: { url: string, filename: string, uploadedAt: string }) => void, label?: string }) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [loading, setLoading] = useState(false)

  const onPick = () => inputRef.current?.click()

  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.type !== 'application/pdf') return toast.error('Only PDF allowed')
    const form = new FormData()
    form.append('file', file)
    setLoading(true)
    try {
      const res = await fetch('/api/upload/pdf', { method: 'POST', body: form })
      const json = await res.json()
      if (!res.ok) throw new Error(json.message || 'Upload failed')
      onUploaded({ ...json, uploadedAt: json.uploadedAt })
      toast.success('Uploaded')
    } catch (e: unknown) {
      const error = e as Error
      toast.error(error.message || 'Upload failed')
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





