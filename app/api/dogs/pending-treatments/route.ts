import { NextRequest, NextResponse } from 'next/server'
import Dog from '@/models/Dog'
import { connectDB } from '@/lib/db'
import { calculateTreatmentDates } from '@/utils/treatment'

// GET /api/dogs/pending-treatments
// Returns count and list of active dogs with missing treatment entries for current date
export async function GET(req: NextRequest) {
  try {
    await connectDB()
    
    // Normalize current date to midnight for comparison
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    
    // Query all active dogs with only necessary fields for performance
    // Exclude ABC dogs that have been transferred to IPD
    const activeDogs = await Dog.find(
      { 
        status: 'active',
        $or: [
          { caseType: 'ipd-opd' },
          { caseType: 'abc', transferStatus: { $ne: 'moved-to-ipd' } }
        ]
      },
      {
        _id: 1,
        name: 1,
        tokenNumber: 1,
        caseType: 1,
        admissionDate: 1,
        treatments: 1,
        transferStatus: 1
      }
    ).lean()
    
    // Filter dogs with missing treatments for current date
    const dogsWithMissingTreatments = activeDogs
      .filter(dog => {
        // Skip dogs without admission date
        if (!dog.admissionDate) return false
        
        // Calculate all expected treatment dates
        const expectedDates = calculateTreatmentDates(dog.admissionDate)
        
        // Check if today is in the expected dates range
        const todayExpected = expectedDates.some(date => {
          const d = new Date(date)
          d.setHours(0, 0, 0, 0)
          return d.getTime() === today.getTime()
        })
        
        if (!todayExpected) return false
        
        // Check if treatment exists for today
        const hasTreatmentForToday = dog.treatments?.some((treatment: any) => {
          const treatmentDate = new Date(treatment.date)
          treatmentDate.setHours(0, 0, 0, 0)
          return treatmentDate.getTime() === today.getTime()
        })
        
        // Include dog if treatment is missing for today
        return !hasTreatmentForToday
      })
      .map(dog => {
        // Calculate all missing dates (not just today) for display
        const expectedDates = calculateTreatmentDates(dog.admissionDate!)
        const missingDates = expectedDates.filter(expectedDate => {
          const expDate = new Date(expectedDate)
          expDate.setHours(0, 0, 0, 0)
          
          const hasTreatment = dog.treatments?.some((treatment: any) => {
            const treatmentDate = new Date(treatment.date)
            treatmentDate.setHours(0, 0, 0, 0)
            return treatmentDate.getTime() === expDate.getTime()
          })
          
          return !hasTreatment
        })
        
        return {
          _id: dog._id,
          name: dog.name,
          tokenNumber: dog.tokenNumber,
          caseType: dog.caseType,
          admissionDate: dog.admissionDate,
          missingDates: missingDates
        }
      })
    
    return NextResponse.json({
      count: dogsWithMissingTreatments.length,
      dogs: dogsWithMissingTreatments
    })
    
  } catch (error) {
    console.error('Error fetching pending treatments:', error)
    return NextResponse.json(
      { 
        message: 'Internal server error',
        count: 0,
        dogs: []
      },
      { status: 500 }
    )
  }
}
