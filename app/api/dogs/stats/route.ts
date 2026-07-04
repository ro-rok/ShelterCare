import { NextResponse, NextRequest } from 'next/server'
import Dog from '@/models/Dog'
import { connectDB, isMockMode } from '@/lib/db'
import { getStatsCache, setStatsCache, CACHE_DURATION } from '@/lib/statsCache'

// GET /api/dogs/stats - get dashboard statistics
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const caseType = searchParams.get('caseType')

    // Check cache first
    const cache = getStatsCache()
    const now = Date.now()
    if (cache.data && (now - cache.timestamp) < CACHE_DURATION) {
      return NextResponse.json(cache.data)
    }

    const mockStats = {
      ipdOpdActive: 5,
      abcActive: 8,
      totalActive: 13,
      total: 13,
      severe: 3,
      recovered: 2,
      abcSuccess: 1
    }

    if (isMockMode()) {
      setStatsCache(mockStats)
      return NextResponse.json(mockStats)
    }

    const connection = await connectDB()
    if (!connection) {
      setStatsCache(mockStats)
      return NextResponse.json(mockStats)
    }

    let ipdOpdActive = 0
    let abcActive = 0

    if (caseType === 'ipd-opd') {
      ipdOpdActive = await Dog.countDocuments({
        status: 'active',
        $or: [{ caseType: 'ipd-opd' }, { caseType: { $exists: false } }]
      })
    } else if (caseType === 'abc') {
      abcActive = await Dog.countDocuments({
        status: 'active',
        caseType: 'abc',
        transferStatus: { $ne: 'moved-to-ipd' }
      })
    } else {
      ipdOpdActive = await Dog.countDocuments({
        status: 'active',
        $or: [{ caseType: 'ipd-opd' }, { caseType: { $exists: false } }]
      })
      abcActive = await Dog.countDocuments({
        status: 'active',
        caseType: 'abc',
        transferStatus: { $ne: 'moved-to-ipd' }
      })
    }

    const totalActive = ipdOpdActive + abcActive
    const severe = await Dog.countDocuments({ status: 'active', severity: 'High' })
    const recovered = await Dog.countDocuments({ status: 'released' })
    const abcSuccess = await Dog.countDocuments({ status: 'released', caseType: 'abc' })

    const stats = { ipdOpdActive, abcActive, totalActive, total: totalActive, severe, recovered, abcSuccess }
    setStatsCache(stats)

    return NextResponse.json(stats)
  } catch (error) {
    console.error('Error fetching dog stats:', error)
    const cache = getStatsCache()
    if (cache.data) return NextResponse.json(cache.data)
    return NextResponse.json({ ipdOpdActive: 0, abcActive: 0, totalActive: 0, total: 0, severe: 0, recovered: 0, abcSuccess: 0 })
  }
}
