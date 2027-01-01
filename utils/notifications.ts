import dayjs from 'dayjs'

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
