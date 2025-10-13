import dayjs from 'dayjs'
import Twilio from 'twilio'

export function buildReminderMessage(dog: any) {
  const name = dog.name
  const condition = (dog.generalCondition||[]).join(', ') || 'General'
  const daysAgo = dayjs().diff(dayjs(dog.updatedAt || dog.createdAt), 'day')
  return `Reminder: Check on ${name} (${condition} case). Last updated ${daysAgo} days ago.`
}

export function buildSeverityReminder(dog: any) {
  const name = dog.name
  const severity = dog.severity || 'Unknown'
  const daysAgo = dayjs().diff(dayjs(dog.updatedAt || dog.createdAt), 'day')
  return `🚨 HIGH SEVERITY ALERT: ${name} (${severity} severity) needs immediate attention. Last checked ${daysAgo} days ago.`
}

export function buildBloodTestReminder(dog: any, daysSinceLastTest: number) {
  const name = dog.name
  return `🩸 BLOOD TEST REMINDER: ${name} needs a blood test. Last test was ${daysSinceLastTest} days ago.`
}

export async function sendWhatsAppMessage(to: string, message: string) {
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_WHATSAPP_NUMBER) {
    console.warn('Twilio credentials not configured, skipping WhatsApp message')
    return { success: false, error: 'Twilio not configured' }
  }

  try {
    const client = Twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
    const result = await client.messages.create({
      from: process.env.TWILIO_WHATSAPP_NUMBER,
      to: `whatsapp:${to}`,
      body: message
    })
    return { success: true, sid: result.sid }
  } catch (error) {
    console.error('WhatsApp message failed:', error)
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
  }
}




