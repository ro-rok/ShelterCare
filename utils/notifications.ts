import dayjs from 'dayjs'

export function buildSeverityReminder(dog: any) {
  const name = dog.name
  const condition = (dog.generalCondition||[]).join(', ') || 'General'
  return `Daily Reminder: High severity case - ${name} (${condition}). Please review and update.`
}

export function buildBloodTestReminder(dog: any, daysSince: number) {
  const name = dog.name
  const tests = (dog.bloodTest?.tests||[]).join(', ') || 'Blood Test'
  return `Reminder: ${name} requires ${tests}. No new report for ${daysSince} days.`
}

export async function sendWhatsAppMessage(to: string, message: string) {
  const token = process.env.WHATSAPP_CLOUD_API_TOKEN
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID
  if (!token || !phoneId) throw new Error('WhatsApp Cloud API env not set')
  const r = await fetch(`https://graph.facebook.com/v19.0/${phoneId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: message } })
  })
  const json = await r.json()
  if (!r.ok) throw new Error(json?.error?.message || 'Failed to send message')
  return json
}




