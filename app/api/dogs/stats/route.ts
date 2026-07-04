import { NextResponse, NextRequest } from 'next/server'
import Dog from '@/models/Dog'
import { connectDB, isMockMode } from '@/lib/db'

// Simple in-memory cache
let cache: {
  data: { 
    ipdOpdActive: number
    abcActive: number
    totalActive: number
    total: number
    severe: number
    recovered: number
    abcSuccess: number
    debug?: any 
  } | null
  timestamp: number
} = {
  data: null,
  timestamp: 0
}

const CACHE_DURATION = 10 * 1000 // 10 seconds in milliseconds

// GET /api/dogs/stats - get dashboard statistics
export async function GET(request: NextRequest) {
  try {
    // Get query parameters for filtering
    const searchParams = request.nextUrl.searchParams
    const caseType = searchParams.get('caseType') // 'ipd-opd' or 'abc'
    const status = searchParams.get('status') || 'active'

    // Check cache first
    const now = Date.now()
    if (cache.data && (now - cache.timestamp) < CACHE_DURATION) {
      return NextResponse.json(cache.data)
    }

    // Use mock data if MongoDB is not available
    if (isMockMode()) {
      const mockStats = {
        ipdOpdActive: 5,
        abcActive: 8,
        totalActive: 13,
        total: 13,
        severe: 3,
        recovered: 2,
        abcSuccess: 1
      }
      cache.data = mockStats
      cache.timestamp = now
      return NextResponse.json(mockStats)
    }

    const connection = await connectDB()
    if (!connection) {
      // Fallback to mock data if connection fails
      const mockStats = {
        ipdOpdActive: 5,
        abcActive: 8,
        totalActive: 13,
        total: 13,
        severe: 3,
        recovered: 2,
        abcSuccess: 1
      }
      cache.data = mockStats
      cache.timestamp = now
      return NextResponse.json(mockStats)
    }

    // Build base filter - only filter by status
    const baseFilter = { status: 'active' }

    // Count based on caseType parameter
    let ipdOpdActive = 0
    let abcActive = 0

    if (caseType === 'ipd-opd') {
      // Only count IPD/OPD
      ipdOpdActive = await Dog.countDocuments({
        status: 'active',
        $or: [
          { caseType: 'ipd-opd' },
          { caseType: { $exists: false } } // Default to IPD/OPD if caseType not set
        ]
      })
    } else if (caseType === 'abc') {
      // Only count ABC
      abcActive = await Dog.countDocuments({
        status: 'active',
        caseType: 'abc'
      })
    } else {
      // Count both if no specific caseType
      ipdOpdActive = await Dog.countDocuments({
        status: 'active',
        $or: [
          { caseType: 'ipd-opd' },
          { caseType: { $exists: false } }
        ]
      })

      abcActive = await Dog.countDocuments({
        status: 'active',
        caseType: 'abc'
      })
    }

    // Calculate total active
    const totalActive = ipdOpdActive + abcActive

    // Get additional stats for AnalyticsBar
    const severe = await Dog.countDocuments({
      status: 'active',
      severity: 'High'
    })

    const recovered = await Dog.countDocuments({
      status: 'released'
    })

    const abcSuccess = await Dog.countDocuments({
      status: 'released',
      caseType: 'abc'
    })

    const stats = {
      ipdOpdActive,
      abcActive,
      totalActive,
      total: totalActive,
      severe,
      recovered,
      abcSuccess
    }

    // Update cache
    cache.data = stats
    cache.timestamp = now

    return NextResponse.json(stats)
  } catch (error) {
    console.error('Error fetching dog stats:', error)
    
    // Return cached data if available, even if expired
    if (cache.data) {
      return NextResponse.json(cache.data)
    }
    
    // Fallback to mock data on error
    const mockStats = {
      ipdOpdActive: 0,
      abcActive: 0,
      totalActive: 0,
      total: 0,
      severe: 0,
      recovered: 0,
      abcSuccess: 0
    }
    return NextResponse.json(mockStats)
  }
}

// Helper function to invalidate cache (can be called from other routes)
export function invalidateStatsCache() {
  cache.data = null
  cache.timestamp = 0
}
