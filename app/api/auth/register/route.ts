import { NextRequest, NextResponse } from 'next/server'
import { connectDB } from '@/lib/db'
import User from '@/models/User'

export async function POST(req: NextRequest) {
  await connectDB()
  const body = await req.json()
  const { name, email, password, designation, is_admin } = body || {}

  if (!name || !email || !password || !designation) {
    return NextResponse.json({ message: 'Missing fields' }, { status: 400 })
  }

  try {
    const exists = await User.findOne({ email })
    if (exists) return NextResponse.json({ message: 'Email already registered' }, { status: 409 })

    const user = await User.create({ name, email, password, designation, is_admin: !!is_admin })
    return NextResponse.json({ _id: user._id, name: user.name, email: user.email, designation: user.designation, is_admin: user.is_admin }, { status: 201 })
  } catch (e: unknown) {
    const error = e as Error
    return NextResponse.json({ message: error.message || 'Registration failed' }, { status: 400 })
  }
}





