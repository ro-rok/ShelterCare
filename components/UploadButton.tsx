'use client'
import { useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { uploadDocumentFile, type DocumentUploadField } from '@/lib/client/documents'

const compressImage = async (file: File, maxWidth = 1920, quality = 0.8): Promise<File> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let width = img.width
        let height = img.height
        if (width > maxWidth) {
          height = (maxWidth / width) * height
          width = maxWidth
        }
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('Could not get canvas context'))
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        canvas.toBlob((blob) => {
          if (!blob) {
            reject(new Error('Failed to compress image'))
            return
          }
          resolve(new File([blob], file.name, { type: blob.type || file.type }))
        }, file.type === 'image/png' ? 'image/png' : 'image/jpeg', quality)
      }
      img.onerror = () => reject(new Error('Failed to load image'))
      img.src = e.target?.result as string
    }
    reader.onerror = () => reject(new Error('Failed to read file'))
    reader.readAsDataURL(file)
  })
}

export default function UploadButton({ label = 'Upload', onUploaded, field }: { label?: string, onUploaded: (url: string) => void, field: DocumentUploadField }) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [loading, setLoading] = useState(false)

  const onClick = () => inputRef.current?.click()
  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 10 * 1024 * 1024) {
      toast.error(`File "${file.name}" is too large to compress safely`)
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    setLoading(true)
    try {
      let fileToUpload = file
      if (file.type === 'image/jpeg' || file.type === 'image/png') {
        try {
          fileToUpload = await compressImage(file)
        } catch {
          // Use the original when this browser cannot decode it; server validation remains authoritative.
        }
      }
      if (fileToUpload.size > 3 * 1024 * 1024) throw new Error('File is too large (max 3MB)')
      const document = await uploadDocumentFile(fileToUpload, field)
      onUploaded(document.reference)
      toast.success('Uploaded')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Upload error')
    } finally {
      setLoading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/gif,image/webp" onChange={onChange} hidden />
      <button type="button" onClick={onClick} disabled={loading} className="rounded-md border border-gray-200 px-3 py-1 text-sm hover:bg-gray-50 disabled:opacity-60 dark:border-gray-800 dark:hover:bg-gray-900">
        {loading ? 'Uploading…' : label}
      </button>
    </div>
  )
}
