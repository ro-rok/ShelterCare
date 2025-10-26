import { NextRequest, NextResponse } from 'next/server'
import { cloudinary } from '@/lib/cloudinary'

// Configure body size limit for this route
export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb',
    },
  },
}

// Placeholder images for mock mode
const placeholderImages = [
  'https://images.unsplash.com/photo-1552053831-71594a27632d?w=400',
  'https://images.unsplash.com/photo-1548199973-03cce0bbc87b?w=400',
  'https://images.unsplash.com/photo-1583337130417-3346a1be7dee?w=400',
  'https://images.unsplash.com/photo-1551717743-49959800b1f6?w=400',
  'https://images.unsplash.com/photo-1559757148-5c350d0d3c56?w=400',
  'https://images.unsplash.com/photo-1576091160399-112ba8d25d1f?w=400',
  'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=400',
  'https://images.unsplash.com/photo-1607619056574-7b8d3ee536b2?w=400',
  'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=400'
]

export async function POST(req: NextRequest) {
  // Check if Cloudinary is configured
  const hasCloudinaryConfig = !!(process.env.CLOUDINARY_URL || (
    process.env.CLOUDINARY_CLOUD_NAME && 
    process.env.CLOUDINARY_API_KEY && 
    process.env.CLOUDINARY_API_SECRET
  ))

  if (!hasCloudinaryConfig) {
    // Return a random placeholder image for mock mode
    const randomImage = placeholderImages[Math.floor(Math.random() * placeholderImages.length)]
    return NextResponse.json({ 
      url: randomImage, 
      public_id: `mock_${Date.now()}`,
      mock: true 
    })
  }

  const contentType = req.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    const { file, folder } = await req.json()
    if (!file) return NextResponse.json({ message: 'file is required (base64 or remote URL)' }, { status: 400 })
    const res = await cloudinary.uploader.upload(file, { folder: folder || 'sheltercare' })
    return NextResponse.json({ url: res.secure_url, public_id: res.public_id })
  }

  // Handle multipart/form-data
  const form = await req.formData()
  const file = form.get('file') as File | null
  const folder = (form.get('folder') as string) || 'sheltercare'
  if (!file) return NextResponse.json({ message: 'file is required' }, { status: 400 })
  const arrayBuffer = await file.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)
  const res = await cloudinary.uploader.upload(`data:${file.type};base64,${buffer.toString('base64')}`, { folder })
  return NextResponse.json({ url: res.secure_url, public_id: res.public_id })
}


