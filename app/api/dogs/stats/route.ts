import { NextRequest, NextResponse } from 'next/server'
import { connectDB, isMockMode } from '@/lib/db'
import Dog from '@/models/Dog'
import { mockApi } from '@/lib/mockData'

export async function GET(_req: NextRequest) {
  try {
    // Use mock data if MongoDB is not available
    if (isMockMode()) {
      const stats = await mockApi.getStats()
      return NextResponse.json(stats)
    }

    const connection = await connectDB()
    if (!connection) {
      // Fallback to mock data if connection fails
      const stats = await mockApi.getStats()
      return NextResponse.json(stats)
    }

    const total = await Dog.countDocuments({})
    const severe = await Dog.countDocuments({ severity: 'High', status: { $ne: 'deceased' } })
    const recovered = await Dog.countDocuments({ status: 'released' })
    const pendingRemarks = await Dog.countDocuments({ remarksPending: true, status: 'active' })
    const abcSuccess = await Dog.countDocuments({ abcCase: true, status: 'released' })
    return NextResponse.json({ total, severe, recovered, pendingRemarks, abcSuccess })
  } catch (error) {
    console.error('Error fetching dog stats:', error)
    // Fallback to mock data on any error
    const stats = await mockApi.getStats()
    return NextResponse.json(stats)
  }
}


