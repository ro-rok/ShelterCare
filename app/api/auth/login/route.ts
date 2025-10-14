import { NextRequest, NextResponse } from 'next/server'
import { connectDB } from '@/lib/db'
import User from '@/models/User'
import { signJwt, setSessionCookie } from '@/lib/auth'

export async function POST(req: NextRequest) {
  await connectDB()
  const { email, password } = await req.json()
  if (!email || !password) return NextResponse.json({ message: 'Missing credentials' }, { status: 400 })

  const user = await User.findOne({ email })
  if (!user) return NextResponse.json({ message: 'Invalid email or password' }, { status: 401 })
  const ok = await user.comparePassword(password)
  if (!ok) return NextResponse.json({ message: 'Invalid email or password' }, { status: 401 })

  const token = signJwt({ _id: String(user._id), name: user.name, email: user.email, designation: user.designation, is_admin: user.is_admin })
  await setSessionCookie(token)
  return NextResponse.json({ user: { _id: user._id, name: user.name, email: user.email, designation: user.designation, is_admin: user.is_admin } })
}


