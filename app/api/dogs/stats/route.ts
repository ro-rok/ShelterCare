import { NextRequest, NextResponse } from 'next/server'
import { connectDB, isMockMode } from '@/lib/db'
import Dog from '@/models/Dog'
import { mockApi } from '@/lib/mockData'

export async function GET(req: NextRequest) {
  // Use mock data if MongoDB is not available
  if (isMockMode()) {
    const stats = await mockApi.getStats()
    return NextResponse.json(stats)
  }

  await connectDB()
  const total = await Dog.countDocuments({})
  const severe = await Dog.countDocuments({ severity: 'High', status: { $ne: 'deceased' } })
  const recovered = await Dog.countDocuments({ status: 'released' })
  const pendingRemarks = await Dog.countDocuments({ remarksPending: true, status: 'active' })
  const abcSuccess = await Dog.countDocuments({ abcCase: true, status: 'released' })
  return NextResponse.json({ total, severe, recovered, pendingRemarks, abcSuccess })
}


