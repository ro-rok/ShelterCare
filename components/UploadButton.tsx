'use client'
import { useRef, useState } from 'react'
import toast from 'react-hot-toast'

// Helper function to compress image
const compressImage = async (file: File, maxWidth = 1920, quality = 0.8): Promise<File> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let width = img.width
        let height = img.height

        // Resize if too large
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
          const compressedFile = new File([blob], file.name, { type: file.type })
          resolve(compressedFile)
        }, file.type, quality)
      }
      img.onerror = () => reject(new Error('Failed to load image'))
      img.src = e.target?.result as string
    }
    reader.onerror = () => reject(new Error('Failed to read file'))
    reader.readAsDataURL(file)
  })
}

export default function UploadButton({ label = 'Upload', onUploaded, folder = 'sheltercare' }: { label?: string, onUploaded: (url: string) => void, folder?: string }) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [loading, setLoading] = useState(false)

  const onClick = () => inputRef.current?.click()
  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : []
    if (files.length === 0) return
    
    // Validate file sizes (max 10MB before compression)
    const maxSize = 10 * 1024 * 1024 // 10MB
    for (const file of files) {
      if (file.size > maxSize) {
        toast.error(`File "${file.name}" is too large (max 10MB)`)
        if (inputRef.current) inputRef.current.value = ''
        return
      }
    }
    
    setLoading(true)
    try {
      for (const file of files) {
        let fileToUpload = file
        
        // Compress images (not PDFs)
        if (file.type.startsWith('image/') && file.type !== 'image/gif') {
          try {
            fileToUpload = await compressImage(file)
            toast.success(`Compressed ${file.name}`)
          } catch (compressionError) {
            console.warn('Failed to compress image:', compressionError)
            // Continue with original file if compression fails
          }
        }
        
        const form = new FormData()
        form.append('file', fileToUpload)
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




