/* The page tells one morning from the same invented records as the demo. */
import { arrange, plural, reasons } from '../../../components/rounds/app/route'
import { isOpen, needsToday, todayEntry } from '../../../components/rounds/model/rules'
import type { Case } from '../../../components/rounds/model/types'
import { seed } from '../rounds/engine/seed'

const cases = seed().cases.filter(isOpen), by = (id: string) => cases.find(c => c.id === id)!
export const ADMISSION = arrange(cases, 'admission').map(by), ATTENTION = arrange(cases, 'attention').map(by)
export const TOTAL = cases.length, WAITING = cases.filter(needsToday).length, WRITTEN = TOTAL - WAITING
export const waits = (c: Case) => needsToday(c)
export const whys = (c: Case) => { const r = reasons(c).filter(x => x.kind !== 'entry').map(x => x.short); return r.length ? r : ["Today's entry"] }
export const bruno = by('bruno'), tuffy = by('tuffy'), six = by('abc-2041')
export const sixDays = six.treatments.map(t => t.text)
/** Invented notes that finish the round on this page. */
const TODAY: Record<string, string> = { 'abc-2041': 'Swelling smaller. Cone kept on.', bruno: 'Drip given. Ate half a bowl.', tuffy: 'Coughing less. Ate a little.', chikki: 'Came off the mat to eat.', raja: 'Short walk. Ate well.', 'abc-2042': 'Incision dry. Finished breakfast.', kaali: 'Quiet morning. Drank well.', 'abc-2046': 'Resting. Ate half portion.', 'abc-2045': 'Alert. Ate well.' }
export const closing = ATTENTION.map(c => ({ c, note: todayEntry(c)?.text ?? TODAY[c.id] }))
export const FILTERS: { label: string; test: (c: Case) => boolean }[] = [
  { label: 'Everyone', test: () => true },
  { label: 'High severity', test: c => c.severity === 'High' },
  { label: 'Blood test due', test: c => reasons(c).some(r => r.kind === 'blood') },
  { label: 'Kennel KL-2', test: c => c.kennelCluster === 'KL-2' },
  { label: 'No note today', test: waits },
]
export { plural }
