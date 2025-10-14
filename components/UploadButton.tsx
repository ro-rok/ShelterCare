'use client'
import { useRef, useState } from 'react'
import toast from 'react-hot-toast'

export default function UploadButton({ label = 'Upload', onUploaded, folder = 'sheltercare' }: { label?: string, onUploaded: (url: string) => void, folder?: string }) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [loading, setLoading] = useState(false)

  const onClick = () => inputRef.current?.click()
  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : []
    if (files.length === 0) return
    setLoading(true)
    try {
      for (const file of files) {
        const form = new FormData()
        form.append('file', file)
        form.append('folder', folder)
        const endpoint = file.type === 'application/pdf' ? '/api/upload/pdf' : '/api/upload'
        const res = await fetch(endpoint, { method: 'POST', body: form })
        let json: { url?: string; error?: { message?: string }; message?: string } | null = null
        try { json = await res.json() } catch {}
        if (!res.ok) {
          const msg = (json && (json.error?.message || json.message)) || `${res.status} ${res.statusText}` || 'Upload failed'
          throw new Error(msg)
        }
        if (json?.url) onUploaded(json.url)
      }
      toast.success('Uploaded')
    } catch (e: unknown) {
      const error = e as Error
      toast.error(error?.message || 'Upload error')
    } finally {
      setLoading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div>
      <input ref={inputRef} type="file" multiple onChange={onChange} hidden />
      <button type="button" onClick={onClick} disabled={loading} className="rounded-md border border-gray-200 px-3 py-1 text-sm hover:bg-gray-50 disabled:opacity-60 dark:border-gray-800 dark:hover:bg-gray-900">
        {loading ? 'Uploading…' : label}
      </button>
    </div>
  )
}




