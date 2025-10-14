import { NextRequest, NextResponse } from 'next/server'
import Dog from '@/models/Dog'
import { connectDB } from '@/lib/db'
import { computeSeverity } from '@/utils/severity'

// GET /api/dogs/[id]
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connectDB()
  const { id } = await params
  const dog = await Dog.findById(id)
  if (!dog) return NextResponse.json({ message: 'Not found' }, { status: 404 })
  return NextResponse.json(dog)
}

// PUT /api/dogs/[id] - limited updates (drip, blood test fields, reports, remarks)
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  await connectDB()
  const { id } = await params
  const body = await req.json()

  const allowed: Record<string, any> = {}
  if ('lastDripTime' in body) allowed.lastDripTime = body.lastDripTime
  if ('remarks' in body) allowed.remarks = body.remarks
  if ('status' in body) {
    allowed.status = body.status
    // Business rule: Only active dogs can have pending remarks
    // Clear pending remarks flag when dog is released or deceased
    if (body.status === 'released' || body.status === 'deceased') {
      allowed.remarksPending = false
    }
  }
  if ('deceased' in body) allowed.deceased = body.deceased
  if ('bloodTest' in body) {
    const bt = body.bloodTest || {}
    allowed['bloodTest.required'] = bt.required
    if (bt.tests) allowed['bloodTest.tests'] = bt.tests
    if (bt.lastReportDate) allowed['bloodTest.lastReportDate'] = bt.lastReportDate
    if (bt.reports) allowed['bloodTest.reports'] = bt.reports
  }
  if (Array.isArray(body.prescriptionImages)) allowed.prescriptionImages = body.prescriptionImages

  // Auto recompute severity if generalCondition provided in limited update
  if (Array.isArray(body.generalCondition)) {
    allowed.generalCondition = body.generalCondition
    allowed.severity = computeSeverity(body.generalCondition)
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


