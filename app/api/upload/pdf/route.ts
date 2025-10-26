import { NextRequest, NextResponse } from 'next/server'
import { cloudinary } from '@/lib/cloudinary'

export const runtime = 'nodejs'

// Configure body size limit for this route
export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb',
    },
  },
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') || ''
  if (!contentType.includes('multipart/form-data')) {
    return NextResponse.json({ message: 'Content-Type must be multipart/form-data' }, { status: 415 })
  }

  const form = await req.formData()
  const file = form.get('file') as File | null
  if (!file) return NextResponse.json({ message: 'file is required' }, { status: 400 })
  if (file.type !== 'application/pdf') {
    return NextResponse.json({ message: 'Only PDF allowed' }, { status: 400 })
  }
  const MAX = 10 * 1024 * 1024
  if (file.size > MAX) {
    return NextResponse.json({ message: 'File too large (max 10MB)' }, { status: 413 })
  }

  const arrayBuffer = await file.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)

  try {
    const uploaded = await new Promise<{ secure_url: string }>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream({ resource_type: 'raw', folder: 'sheltercare/reports' }, (err, result) => {
        if (err) return reject(err)
        if (!result) return reject(new Error('Upload failed'))
        resolve(result)
      })
      stream.end(buffer)
    })

    const payload = {
      url: uploaded.secure_url,
      filename: file.name,
      uploadedAt: new Date()
    }
    return NextResponse.json(payload)
  } catch (e: unknown) {
    const error = e as Error
    return NextResponse.json({ message: error.message || 'Upload failed' }, { status: 500 })
  }
}





