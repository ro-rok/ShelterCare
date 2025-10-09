import { NextRequest, NextResponse } from 'next/server'
import { connectDB } from '@/lib/db'
import Dog from '@/models/Dog'
import User from '@/models/User'

export async function POST(req: NextRequest) {
  const token = req.headers.get('x-seed-token')
  if (!process.env.SEED_TOKEN || token !== process.env.SEED_TOKEN) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 })
  }
  await connectDB()
  await Dog.deleteMany({})
  await User.deleteMany({})
  const [doc, para] = await User.insertMany([
    { name: 'Dr. Alice', email: 'doctor@example.com', password: 'password123', designation: 'doctor', is_admin: true },
    { name: 'Bob Paravet', email: 'paravet@example.com', password: 'password123', designation: 'paravet', is_admin: false },
  ])
  const sample = [
    { name: 'Buddy', generalCondition: ['CKD'], pickupLocality: 'Downtown', reporter: { name: 'Alex', contact: '+1234567890' }, admissionDate: new Date(), photos: [], vaccination: { known: true, rabies: true, nineInOne: false }, severity: 'High', status: 'active', admittedBy: { userId: String(para._id), role: 'paravet' }, remarksPending: true, bloodTest: { required: true, tests: ['CBC','KFT'], reports: [] } },
    { name: 'Molly', generalCondition: ['Pneumonia'], pickupLocality: 'East Side', reporter: { name: 'Priya', contact: '+19998887777' }, admissionDate: new Date(), photos: [], status: 'active' },
    { name: 'Rocky', generalCondition: ['ABC'], pickupLocality: 'West End', reporter: { name: 'Sam' }, admissionDate: new Date(), photos: [], abcCase: true, status: 'released' },
  ]
  const created = await Dog.insertMany(sample)
  return NextResponse.json({ inserted: created.length, users: 2 })
}


