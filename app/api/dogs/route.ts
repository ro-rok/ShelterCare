import { NextRequest, NextResponse } from 'next/server'
import Dog from '@/models/Dog'
import { connectDB, isMockMode } from '@/lib/db'
import { computeSeverity } from '@/utils/severity'
import { getSessionUser } from '@/lib/auth'
import { mockApi } from '@/lib/mockData'

// GET /api/dogs - list with filters, search, sort, pagination
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)

  const page = Number(searchParams.get('page') || '1')
  const limit = Math.min(Number(searchParams.get('limit') || '12'), 50)
  const skip = (page - 1) * limit

  const condition = searchParams.get('condition') || undefined
  const severity = searchParams.get('severity') || undefined
  const reporter = searchParams.get('reporter') || undefined
  const vaccination = searchParams.get('vaccination') || undefined // known|unknown
  const status = searchParams.get('status') || undefined
  const admissionFrom = searchParams.get('admissionFrom') || undefined
  const admissionTo = searchParams.get('admissionTo') || undefined
  const q = searchParams.get('q') || undefined
  const sort = searchParams.get('sort') || 'createdAt:desc' // e.g., severity:desc,admissionDate:asc

  // Use mock data if MongoDB is not available
  if (isMockMode()) {
    const mockParams = {
      condition,
      severity,
      reporter,
      vaccination,
      admissionFrom,
      admissionTo,
      q,
      sort,
      page,
      limit
    }
    const result = await mockApi.getDogs(mockParams)
    return NextResponse.json(result)
  }

  await connectDB()
  const query: any = {}
  if (condition) query.generalCondition = { $in: [condition] }
  if (severity) query.severity = severity
  if (reporter) query['reporter.name'] = new RegExp(reporter, 'i')
  if (status) query.status = status
  if (vaccination === 'known') query['vaccination.known'] = true
  if (vaccination === 'unknown') query['vaccination.known'] = false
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

  const sortSpec: any = {}
  for (const token of sort.split(',')) {
    const [field, dir = 'asc'] = token.split(':')
    sortSpec[field] = dir === 'desc' ? -1 : 1
  }

  const [items, total] = await Promise.all([
    Dog.find(query).sort(sortSpec).skip(skip).limit(limit),
    Dog.countDocuments(query)
  ])

  return NextResponse.json({ items, total, page, pages: Math.ceil(total / limit) })
}

// POST /api/dogs - create
export async function POST(req: NextRequest) {
  const session = getSessionUser()
  if (!session) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 })
  const data = await req.json()

  // Auto compute severity
  const generalCondition: string[] = Array.isArray(data.generalCondition) ? data.generalCondition : []
  data.severity = computeSeverity(generalCondition)

  // Business rule: Auto-set High for CKD
  if (generalCondition.map((c: string) => c.toLowerCase()).includes('ckd')) {
    data.severity = 'High'
  }

  // ABC case flag
  data.abcCase = Array.isArray(generalCondition) && generalCondition.includes('ABC')

  // Admission provenance and pending remarks if paravet
  data.admittedBy = { userId: session._id, role: session.designation }
  if (session.designation === 'paravet') {
    data.remarksPending = true
    // Paravet restrictions: cannot set remarks/prescription/bloodTest.reports
    delete data.remarks
    delete data.prescription
    delete data.prescriptionPdfs
    if (data.bloodTest && typeof data.bloodTest === 'object') {
      delete data.bloodTest.reports
    }
  }

  // Use mock data if MongoDB is not available
  if (isMockMode()) {
    const dog = await mockApi.createDog(data)
    return NextResponse.json(dog, { status: 201 })
  }

  await connectDB()
  const dog = await Dog.create(data)
  return NextResponse.json(dog, { status: 201 })
}


