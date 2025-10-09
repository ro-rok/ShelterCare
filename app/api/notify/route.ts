import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'

// WhatsApp Cloud API only
export async function POST(req: NextRequest) {
  const user = getSessionUser()
  if (!user) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 })
  const body = await req.json()
  const { to, message } = body
  if (!to || !message) return NextResponse.json({ message: 'to and message required' }, { status: 400 })

  const token = process.env.WHATSAPP_CLOUD_API_TOKEN
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID
  if (!token || !phoneId) return NextResponse.json({ message: 'WhatsApp Cloud API env not set' }, { status: 500 })

  const r = await fetch(`https://graph.facebook.com/v19.0/${phoneId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to, // E.164 number, e.g., +1234567890
      type: 'text',
      text: { body: message }
    })
  })
  const json = await r.json()
  if (!r.ok) return NextResponse.json(json, { status: 500 })
  return NextResponse.json(json)
}


