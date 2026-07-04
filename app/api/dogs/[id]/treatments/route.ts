import { NextRequest, NextResponse } from 'next/server'
import Dog from '@/models/Dog'
import { connectDB } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { isTreatmentLocked } from '@/utils/treatment'

// POST /api/dogs/[id]/treatments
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
    
    const { id } = await params
    const body = await req.json()
    
    // Validate required fields
    if (!body.date) {
      return NextResponse.json(
        { message: 'Treatment date is required' },
        { status: 400 }
      )
    }
    
    if (!body.text || body.text.trim() === '') {
      return NextResponse.json(
        { message: 'Treatment text cannot be empty' },
        { status: 400 }
      )
    }
    
    // Parse and normalize the date
    const treatmentDate = new Date(body.date)
    treatmentDate.setHours(0, 0, 0, 0)
    
    // Validate date is not in the future
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    
    if (treatmentDate > today) {
      return NextResponse.json(
        { message: 'Cannot add treatment for future dates' },
        { status: 400 }
      )
    }
    
    // Validate date is not locked (past date) - but allow today's treatment
    if (treatmentDate < today && isTreatmentLocked(treatmentDate)) {
      return NextResponse.json(
        { message: 'Cannot modify treatment for past dates' },
        { status: 403 }
      )
    }
    
    // Find the dog
    const dog = await Dog.findById(id)
    if (!dog) {
      return NextResponse.json(
        { message: 'Dog not found' },
        { status: 404 }
      )
    }
    
    // Find existing treatment entry for this date
    const existingTreatmentIndex = dog.treatments.findIndex((t: any) => {
      const tDate = new Date(t.date)
      tDate.setHours(0, 0, 0, 0)
      return tDate.getTime() === treatmentDate.getTime()
    })
    
    const treatmentEntry = {
      date: treatmentDate,
      text: body.text.trim(),
      enteredBy: {
        userId: user._id,
        name: user.name
      },
      enteredAt: new Date()
    }
    
    // Update or create treatment entry
    if (existingTreatmentIndex >= 0) {
      // Update existing entry
      dog.treatments[existingTreatmentIndex] = treatmentEntry
    } else {
      // Add new entry
      dog.treatments.push(treatmentEntry)
    }
    
    // Save the dog document
    await dog.save()
    
    return NextResponse.json({
      success: true,
      treatment: treatmentEntry
    })
    
  } catch (error) {
    console.error('Error saving treatment:', error)
    return NextResponse.json(
      { message: 'Internal server error' },
      { status: 500 }
    )
  }
}
