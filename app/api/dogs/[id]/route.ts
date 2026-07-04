import { NextRequest, NextResponse } from 'next/server'
import Dog from '@/models/Dog'
import { connectDB } from '@/lib/db'
import { computeSeverity } from '@/utils/severity'
import { invalidateStatsCache } from '@/app/api/dogs/stats/route'

// GET /api/dogs/[id]
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connectDB()
  const { id } = await params
  const dog = await Dog.findById(id)
  if (!dog) return NextResponse.json({ message: 'Not found' }, { status: 404 })
  return NextResponse.json(dog)
}

// PUT /api/dogs/[id] - update dog record
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connectDB()
  const { id } = await params
  const body = await req.json()

  // Allow updating all fields except _id, createdAt, updatedAt
  const allowed: Record<string, any> = {}
  const allowedFields = [
    'name', 'age', 'gender', 'identificationMark', 'photos', 'pickupLocality',
    'reporter', 'admissionDate', 'vaccination', 'health', 'generalCondition',
    'remarks', 'bloodTest', 'lastFeedingTime', 'surgeryTime', 'prescription',
    'prescriptionImages', 'prescriptionPdfs', 'releaseDate', 'severity',
    'lastDripTime', 'remarksPending', 'status', 'admittedBy', 'abcCase',
    'deceased', 'caseType', 'tokenNumber', 'feederName', 'feederContact',
    'pickupCabDriver', 'kennelCluster', 'earNotching', 'microchipped',
    'vaccinationDate', 'treatments', 'gpsPickupLocationPhoto', 'gpsDropLocationPhoto',
    'pickupBy', 'dropBackBy', 'microchipNumber', 'transferredFromKennel',
    'transferLink', 'transferStatus', 'causeOfDeath'
  ]

  for (const field of allowedFields) {
    if (field in body) {
      allowed[field] = body[field]
    }
  }

  // Auto recompute severity if generalCondition provided
  if (Array.isArray(body.generalCondition)) {
    allowed.severity = computeSeverity(body.generalCondition)
  }

  // Invalidate stats cache when status changes
  if ('status' in body) {
    invalidateStatsCache()
  }

  const updated = await Dog.findByIdAndUpdate(id, { $set: allowed }, { new: true })
  if (!updated) return NextResponse.json({ message: 'Not found' }, { status: 404 })
  return NextResponse.json(updated)
}

// DELETE /api/dogs/[id]
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connectDB()
  const { id } = await params
  const deleted = await Dog.findByIdAndDelete(id)
  if (!deleted) return NextResponse.json({ message: 'Not found' }, { status: 404 })
  return NextResponse.json({ success: true })
}


