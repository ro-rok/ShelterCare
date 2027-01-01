/* The public demo: the working app's own screens, handed an in-browser stand-in for the server and invented records.
   It imports no server code and calls no API. */
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Shell } from '../../../components/rounds/app/main'
import { AppRoot, configureRouter, useApp, useSignIn } from '../../../components/rounds/kit'
import { ROLE_LABEL } from '../../../components/rounds/model/rules'
import { DemoContext, ROLE_USER, userFor } from './context'
import { HOME } from '../links'
import { demoApi } from './engine/api'
import { DEMO_PASSPHRASE } from './engine/seed'
import { DEMO_STORAGE_KEY, Store, type StorageLike } from './engine/store'
import { fixtures, sampleFile } from './fixtures'
import { IdDrawing } from './identity'
import { DemoBar, SHOW } from './tour'

const params = new URLSearchParams(location.search)
const embed = params.get('embed') === '1'
document.documentElement.classList.toggle('embed', embed)
configureRouter({ hash: true, embedded: embed })

/** An embedded copy starts clean and keeps nothing, so it never disturbs the visitor's own demo. */
function browserStorage(): StorageLike | null {
  if (embed) return null
  try { localStorage.getItem(DEMO_STORAGE_KEY); return localStorage } catch { return null }
}
const store = new Store(browserStorage())
const api = demoApi(store, fixtures)
if (!embed) addEventListener('storage', e => { if (e.key === DEMO_STORAGE_KEY) store.reload() })

// Who is being simulated survives a reload in this tab. It is a role switch, not a sign-in.
const ACTOR = DEMO_STORAGE_KEY + '.as'
const asked = params.get('role')
try { store.actorId = asked && asked in ROLE_USER ? ROLE_USER[asked as keyof typeof ROLE_USER] : SHOW ? ROLE_USER.paravet : embed ? null : sessionStorage.getItem(ACTOR) } catch { /* storage unavailable */ }
store.subscribe(() => { try { if (embed) return; if (store.actorId) sessionStorage.setItem(ACTOR, store.actorId); else sessionStorage.removeItem(ACTOR) } catch { /* storage unavailable */ } })

const NOTICE: Partial<Record<Store['mode'], string>> = {
  temporary: 'This browser does not allow saving, so the demo starts again if you reload.',
  degraded: 'This browser could not save the latest change. It stays only until you reload.',
  corrupted: 'The saved demo data could not be read. It was set aside and the invented records were restored.',
}

function EnterAs() {
  const { signedIn } = useApp(), s = useSignIn()
  return <div className="login-as">
    <p>This demo uses invented records, and switching roles here is not a real sign-in. Enter as</p>
    <div>{(['paravet', 'doctor', 'admin'] as const).map(r => <button type="button" className="btn-quiet" key={r} disabled={s.write.state === 'saving'} onClick={() => { const who = userFor(store, r); if (who) signedIn(who) }}>{r === 'admin' ? 'Administrator' : ROLE_LABEL[r]}</button>)}</div>
    <p className="soft">The form above also works with paravet@example.test and the passphrase {DEMO_PASSPHRASE}.</p>
  </div>
}

function App() {
  const [run, setRun] = useState(0)
  const notice = NOTICE[store.mode]
  return <>
    {SHOW ? <DemoBar onRestart={() => setRun(n => n + 1)} /> : <p className="demo-note">Synthetic demo. Nothing here is sent anywhere. <a href={HOME}>About ShelterCare</a></p>}
    {notice && !embed && <p className="demo-warn" role="status">{notice}</p>}
    <Shell key={run} signIn={{ extra: <EnterAs /> }} />
  </>
}

createRoot(document.getElementById('root')!).render(
  <DemoContext.Provider value={store}>
    <AppRoot api={api} picture={(c, view, title) => <IdDrawing c={c} view={view} title={title} />} sample={sampleFile}>
      <App />
    </AppRoot>
  </DemoContext.Provider>,
)
