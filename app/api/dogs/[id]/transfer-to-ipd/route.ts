import { NextRequest, NextResponse } from 'next/server'
import mongoose from 'mongoose'
import Dog from '@/models/Dog'
import { connectDB } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { isDaySix, mapAbcToIpd } from '@/utils/treatment'
import { invalidateStatsCache } from '@/app/api/dogs/stats/route'

// POST /api/dogs/[id]/transfer-to-ipd
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB()
    
    // Get current user from session
    const user = await getSessionUser()
    if (!user) {
      return NextResponse.json(
        { message: 'Unauthorized' },
        { status: 401 }
      )
    }
    
    // Only doctors can perform transfers
    if (user.designation !== 'doctor') {
      return NextResponse.json(
        { message: 'Only doctors can transfer dogs to IPD' },
        { status: 403 }
      )
    }
    
    const { id } = await params
    const body = await req.json()
    
    // Validate severity is provided
    if (!body.severity) {
      return NextResponse.json(
        { message: 'Severity is required' },
        { status: 400 }
      )
    }
    
    // Validate severity value
    const validSeverities = ['Low', 'Moderate', 'High']
    if (!validSeverities.includes(body.severity)) {
      return NextResponse.json(
        { message: 'Invalid severity level. Must be Low, Moderate, or High' },
        { status: 400 }
      )
    }
    
    // Find the ABC dog
    const abcDog = await Dog.findById(id)
    if (!abcDog) {
      return NextResponse.json(
        { message: 'Dog not found' },
        { status: 404 }
      )
    }
    
    // Validate dog is ABC type
    if (abcDog.caseType !== 'abc') {
      return NextResponse.json(
        { message: 'Only ABC dogs can be transferred to IPD' },
        { status: 400 }
      )
    }
    
    // Validate admission date exists
    if (!abcDog.admissionDate) {
      return NextResponse.json(
        { message: 'Cannot transfer: missing admission date' },
        { status: 400 }
      )
    }
    
    // Validate dog not already transferred
    if (abcDog.transferStatus === 'moved-to-ipd') {
      return NextResponse.json(
        { message: 'Dog has already been transferred' },
        { status: 409 }
      )
    }
    
    // Validate required ABC data is present
    if (!abcDog.tokenNumber) {
      return NextResponse.json(
        { message: 'Cannot transfer: missing token number' },
        { status: 400 }
      )
    }
    
    // Start MongoDB transaction for atomicity
    const session = await mongoose.startSession()
    session.startTransaction()
    
    try {
      // Create IPD data using mapping function
      const currentUser = {
        userId: user._id,
        name: user.name
      }
      
      const ipdData = mapAbcToIpd(abcDog, body.severity, currentUser)
      
      // Create new IPD dog record
      const ipdDog = new Dog(ipdData)
      await ipdDog.save({ session })
      
      // Update ABC record with transfer link and status
      abcDog.transferStatus = 'moved-to-ipd'
      abcDog.transferLink = {
        linkedRecordId: ipdDog._id as mongoose.Types.ObjectId,
        transferDate: new Date(),
        transferredBy: {
          userId: user._id,
          name: user.name
        },
        direction: 'abc-to-ipd'
      }
      await abcDog.save({ session })
      
      // Update IPD record with correct transfer link (now that we have ABC ID)
      ipdDog.transferLink = {
        linkedRecordId: abcDog._id as mongoose.Types.ObjectId,
        transferDate: new Date(),
        transferredBy: {
          userId: user._id,
          name: user.name
        },
        direction: 'ipd-from-abc'
      }
      await ipdDog.save({ session })
      
      // Commit transaction
      await session.commitTransaction()
      
      // Invalidate stats cache after successful transfer
      invalidateStatsCache()
      
      return NextResponse.json({
        success: true,
        abcRecord: abcDog,
        ipdRecord: ipdDog
      })
      
    } catch (error) {
      // Rollback transaction on failure
      await session.abortTransaction()
      throw error
    } finally {
      session.endSession()
    }
    
  } catch (error) {
    console.error('Error transferring dog to IPD:', error)
    return NextResponse.json(
      { message: 'Internal server error' },
      { status: 500 }
    )
  }
}
