import { NextRequest, NextResponse } from 'next/server'
import Twilio from 'twilio'

// Supports Twilio WhatsApp or Meta WhatsApp Cloud API

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { to, message, provider = 'twilio' } = body
  if (!to || !message) return NextResponse.json({ message: 'to and message required' }, { status: 400 })

  if (provider === 'twilio') {
    const sid = process.env.TWILIO_ACCOUNT_SID
    const token = process.env.TWILIO_AUTH_TOKEN
    const from = process.env.TWILIO_WHATSAPP_FROM // e.g., whatsapp:+14155238886
    if (!sid || !token || !from) return NextResponse.json({ message: 'Twilio env not set' }, { status: 500 })
    const client = Twilio(sid, token)
    const res = await client.messages.create({ from, to, body: message })
    return NextResponse.json({ sid: res.sid, status: res.status })
  }

  if (provider === 'meta') {
    const token = process.env.WHATSAPP_CLOUD_API_TOKEN
    const phoneId = process.env.WHATSApp_PHONE_NUMBER_ID
    if (!token || !phoneId) return NextResponse.json({ message: 'Meta env not set' }, { status: 500 })
    const r = await fetch(`https://graph.facebook.com/v19.0/${phoneId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: message }
      })
    })
    const json = await r.json()
    if (!r.ok) return NextResponse.json(json, { status: 500 })
    return NextResponse.json(json)
  }

  return NextResponse.json({ message: 'Unsupported provider' }, { status: 400 })
}


