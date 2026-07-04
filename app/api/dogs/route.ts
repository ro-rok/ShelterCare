import { NextRequest, NextResponse } from 'next/server'
import Dog from '@/models/Dog'
import { connectDB, isMockMode } from '@/lib/db'
import { computeSeverity } from '@/utils/severity'
import { mockApi } from '@/lib/mockData'
import { invalidateStatsCache } from '@/app/api/dogs/stats/route'

// GET /api/dogs - list with filters, search, sort, pagination
export async function GET(req: NextRequest) {
  try {
    // Use mock data if MongoDB is not available
    if (isMockMode()) {
      const { searchParams } = new URL(req.url)
      const page = Number(searchParams.get('page') || '1')
      const limit = Math.min(Number(searchParams.get('limit') || '12'), 50)
      const stats = await mockApi.getDogs({ page, limit })
      return NextResponse.json(stats)
    }

    const connection = await connectDB()
    if (!connection) {
      // Fallback to mock data if connection fails
      const { searchParams } = new URL(req.url)
      const page = Number(searchParams.get('page') || '1')
      const limit = Math.min(Number(searchParams.get('limit') || '12'), 50)
      const stats = await mockApi.getDogs({ page, limit })
      return NextResponse.json(stats)
    }

    const { searchParams } = new URL(req.url)

  const page = Number(searchParams.get('page') || '1')
  const limit = Math.min(Number(searchParams.get('limit') || '12'), 50)
  const skip = (page - 1) * limit

  const condition = searchParams.get('condition') || undefined
  const severity = searchParams.get('severity') || undefined
  const status = searchParams.get('status') || undefined // active|released|deceased
  const reporter = searchParams.get('reporter') || undefined
  const vaccination = searchParams.get('vaccination') || undefined // known|unknown
  const admissionFrom = searchParams.get('admissionFrom') || undefined
  const admissionTo = searchParams.get('admissionTo') || undefined
  const caseType = searchParams.get('caseType') || undefined // ipd-opd|abc
  const q = searchParams.get('q') || undefined
  const sort = searchParams.get('sort') || 'createdAt:desc' // e.g., severity:desc,admissionDate:asc

  const query: Record<string, any> = {}
  if (condition) query.generalCondition = { $in: [condition] }
  if (severity) query.severity = severity
  if (status) {
    if (status === 'moved-to-ipd') {
      // Show ABC dogs that have been transferred to IPD
      query.transferStatus = 'moved-to-ipd'
    } else if (status === 'active' && caseType === 'abc') {
      // For active ABC dogs, exclude those that have been transferred
      query.status = 'active'
      query.transferStatus = { $ne: 'moved-to-ipd' }
    } else {
      query.status = status
    }
  } else if (caseType === 'abc') {
    // Default: exclude transferred ABC dogs when no status filter is specified
    query.transferStatus = { $ne: 'moved-to-ipd' }
  }
  if (reporter) query['reporter.name'] = new RegExp(reporter, 'i')
  if (vaccination === 'known') query['vaccination.known'] = true
  if (vaccination === 'unknown') query['vaccination.known'] = false
  if (caseType) query.caseType = caseType
  if (admissionFrom || admissionTo) {
    query.admissionDate = {}
    if (admissionFrom) query.admissionDate.$gte = new Date(admissionFrom)
    if (admissionTo) query.admissionDate.$lte = new Date(admissionTo)
  }
  if (q) {
    query.$or = [
      { name: new RegExp(q, 'i') },
      { pickupLocality: new RegExp(q, 'i') },
    ]
  }

  const sortSpec: Record<string, 1 | -1> = {}
  for (const token of sort.split(',')) {
    const [field, dir = 'asc'] = token.split(':')
    sortSpec[field] = dir === 'desc' ? -1 : 1
  }

    const [items, total] = await Promise.all([
      Dog.find(query).sort(sortSpec).skip(skip).limit(limit),
      Dog.countDocuments(query)
    ])

    return NextResponse.json({ items, total, page, pages: Math.ceil(total / limit) })
  } catch (error) {
    console.error('Error fetching dogs:', error)
    // Fallback to mock data on any error
    const { searchParams } = new URL(req.url)
    const page = Number(searchParams.get('page') || '1')
    const limit = Math.min(Number(searchParams.get('limit') || '12'), 50)
    const stats = await mockApi.getDogs({ page, limit })
    return NextResponse.json(stats)
  }
}

// POST /api/dogs - create
export async function POST(req: NextRequest) {
  try {
    const connection = await connectDB()
    if (!connection) {
      return NextResponse.json({ message: 'Database connection failed' }, { status: 500 })
    }

    const data = await req.json()

    // For ABC dogs without a name, generate one from token number
    if (data.caseType === 'abc' && !data.name && data.tokenNumber) {
      data.name = `ABC-${data.tokenNumber}`
    }

    // Ensure name is not empty string (default to 'Unknown' if needed)
    if (!data.name || data.name.trim() === '') {
      data.name = 'Unknown'
    }

    // Auto compute severity
    const generalCondition: string[] = Array.isArray(data.generalCondition) ? data.generalCondition : []
    data.severity = computeSeverity(generalCondition)

    // Business rule: Auto-set High for CKD
    if (generalCondition.map((c: string) => c.toLowerCase()).includes('ckd')) {
      data.severity = 'High'
    }

    const dog = await Dog.create(data)
    // Invalidate stats cache when new dog is created
    invalidateStatsCache()
    return NextResponse.json(dog, { status: 201 })
  } catch (error) {
    console.error('Error creating dog:', error)
    return NextResponse.json({ message: error instanceof Error ? error.message : 'Failed to create dog' }, { status: 500 })
  }
}



// PUT /api/dogs - update (handled by [id]/route.ts)
// This is a placeholder - actual PUT requests go to /api/dogs/[id]
