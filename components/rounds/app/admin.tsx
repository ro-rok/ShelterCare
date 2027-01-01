/* The administrator's pages: notifications, staff and the security log. */
import { useState, type ReactNode } from 'react'
import { dayOf, FIELD_LABEL, fmtInstant, fmtTime, ROLE_LABEL, type Job, type Staff as Person } from '../model'
import { AlertForm, cx, Dialog, Link, LoadProblem, PasswordForm, Problem, QueueForm, ReasonForm, StaffForm, useApp, useRead, useScreen, useWrite } from '../kit'
import { dayWord, plural } from './route'

const Loading = ({ what }: { what: string }) => <ul className="ledger" role="status" aria-label={`Loading ${what}`}>{[0, 1, 2, 3, 4].map(i => <li key={i} className="row-load"><span><i className="k-skel" style={{ width: 160 + (i % 3) * 40 }} /><i className="k-skel" style={{ width: 340 - (i % 2) * 80 }} /></span></li>)}</ul>
const Pager = ({ page, pages, set }: { page: number; pages: number; set: (n: number) => void }) => pages > 1 ? <div className="pager"><button type="button" className="btn-quiet" disabled={page <= 1} onClick={() => set(page - 1)}>Newer</button><span>Page {page} of {pages}</span><button type="button" className="btn-quiet" disabled={page >= pages} onClick={() => set(page + 1)}>Older</button></div> : null

const JOB_CAN = {
  cancel: (j: Job) => ['pending', 'retryable', 'uncertain'].includes(j.status),
  requeue: (j: Job) => ['failed', 'uncertain'].includes(j.status) && j.attempts < j.maxAttempts,
}
const JOB_LABEL: Record<Job['status'], string> = { pending: 'Pending', claimed: 'Being processed', retryable: 'Retry scheduled', simulated: 'Simulated', sent: 'Sent', failed: 'Failed', cancelled: 'Cancelled', uncertain: 'Uncertain' }
const JOB_HELP: Record<Job['status'], string> = { pending: 'Waiting for the next run.', claimed: 'A worker has this job now. It cannot be cancelled until the attempt ends.', retryable: 'A temporary failure. It will be tried again.', simulated: 'Completed by the simulated provider. No message was delivered to anyone.', sent: 'The provider accepted it.', failed: 'Stopped after a permanent failure or the last attempt.', cancelled: 'Stopped by an administrator.', uncertain: 'The outcome is unknown. Requeueing could send a second message. Decide before acting.' }
const JOB_TITLE: Record<Job['category'], string> = { manual: 'Message to staff', 'high-severity': 'High severity alert', 'blood-test': 'Blood test reminder' }

const GROUPS: { title: string; note: string; of: (j: Job) => boolean }[] = [
  { title: 'Needs a decision', note: 'A person has to judge these. The system will not guess.', of: j => j.status === 'uncertain' || (j.status === 'failed' && JOB_CAN.requeue(j)) },
  { title: 'In the queue', note: 'These move when the scheduled run processes them.', of: j => ['pending', 'retryable', 'claimed'].includes(j.status) },
  { title: 'Finished', note: '', of: () => true },
]
export function Notifications() {
  const { api } = useApp(), h = useScreen('Notifications'), [page, setPage] = useState(1), list = useRead(a => a.listJobs(page), [page], { live: true }), run = useWrite(), [ask, setAsk] = useState<{ j: Job; kind: 'cancel' | 'requeue' } | null>(null), [ran, setRan] = useState<number | null>(null)
  const process = async () => { const r = await run.run(a => a.runJobs!()); if (r) { setRan(r.value); list.reload() } }, used = new Set<string>(), close = () => setAsk(null)
  return <div className="page admin" data-testid="screen-notifications"><div className="page-head"><h1 className="title" ref={h}>Notifications</h1><p>The provider is simulated. No message on this page reaches anyone.</p></div>
    <div className="admin-in"><div>{list.status === 'error' ? <LoadProblem error={list.error} reload={list.reload} /> : !list.data ? <Loading what="notifications" /> : <>
      {!list.data.items.length && <p className="soft">No notification has been queued.</p>}
      {GROUPS.map(g => { const js = list.data!.items.filter(j => !used.has(j.id) && g.of(j)); js.forEach(j => used.add(j.id)); return js.length ? <section className="jobs" key={g.title}><h2>{g.title}<span>{js.length}</span></h2>{g.note && <p className="soft">{g.note}</p>}<ul>{js.map(j => <JobRow key={j.id} j={j} ask={kind => setAsk({ j, kind })} />)}</ul></section> : null })}
      <Pager page={list.data.page} pages={list.data.pages} set={setPage} /></>}</div>
      <aside className="admin-side">{api.runJobs && <section><h2>Run the worker</h2><p className="soft">Processes everything pending or due for a retry. In the working app this happens on a schedule.</p><button type="button" className="btn" data-testid="jobs-run" disabled={run.state === 'saving'} onClick={() => void process()}>{run.state === 'saving' ? 'Running' : 'Run now'}</button><p role="status">{run.state === 'saved' && ran != null && (ran ? `${plural(ran, 'job')} processed by the simulated provider. Nothing was delivered to anyone.` : 'There was nothing to process.')}</p><Problem write={run} onRetry={() => void process()} /></section>}
        <section><h2>Queue a message</h2><p className="soft">It goes to administrators who are set to receive alerts.</p><QueueForm onDone={list.reload} /></section></aside></div>
    <Dialog open={!!ask} onClose={close} title={ask?.kind === 'cancel' ? 'Cancel this notification' : 'Requeue this notification'} className="sheet">{ask && <ReasonForm lead={<><p><strong>{JOB_TITLE[ask.j.category]}, created {fmtInstant(ask.j.createdAt)}</strong></p><p>{ask.kind === 'cancel' ? 'It will not be tried again.' : ask.j.status === 'uncertain' ? 'The first attempt may already have been accepted, so this could create a second message. Ask the recipient first if you can.' : 'It goes back to the queue for the next run.'}</p></>} submit={ask.kind === 'cancel' ? 'Cancel notification' : 'Requeue'} run={(a, r) => (ask.kind === 'cancel' ? a.cancelJob(ask.j.id, r) : a.requeueJob(ask.j.id, r))} onDone={() => { close(); list.reload() }} onCancel={close} />}</Dialog></div>
}
function JobRow({ j, ask }: { j: Job; ask: (k: 'cancel' | 'requeue') => void }) {
  const title = JOB_TITLE[j.category], about = `${title} created ${fmtInstant(j.createdAt)}`
  return <li className={'job job-' + j.status}><p className="job-state"><b>{JOB_LABEL[j.status]}</b><span>{plural(j.attempts, 'attempt')} of {j.maxAttempts}</span></p><div><h3>{title}</h3><p>{JOB_HELP[j.status]}</p>{j.failure && <p>Last error: {j.failure}.</p>}{j.reason && <p>Reason given: {j.reason}</p>}<p className="soft">{j.recipients.length ? `For ${j.recipients.join(', ')}. ` : ''}Created {fmtInstant(j.createdAt)}{j.nextAt && ['pending', 'retryable'].includes(j.status) ? `, due from ${fmtInstant(j.nextAt)}` : ''}</p>{j.recordId && <p><Link to={'/dogs/' + j.recordId}>Open the record<span className="sr"> for the {about}</span></Link></p>}</div>
    <div className="job-acts">{JOB_CAN.requeue(j) && <button type="button" className="btn-quiet" data-testid="job-requeue" onClick={() => ask('requeue')}>Requeue<span className="sr"> {about}</span></button>}{JOB_CAN.cancel(j) && <button type="button" className="btn-quiet" data-testid="job-cancel" onClick={() => ask('cancel')}>Cancel<span className="sr"> {about}</span></button>}</div></li>
}

type Ask = { p: Person; kind: 'access' | 'password' | 'notify' }
export function Staff() {
  const { actor } = useApp(), h = useScreen('Staff'), list = useRead(a => a.listStaff(), [], { live: true }), [ask, setAsk] = useState<Ask | null>(null), close = () => setAsk(null), done = () => { close(); list.reload() }
  const forms: Record<Ask['kind'], (p: Person) => [string, ReactNode]> = {
    access: p => [p.disabled ? `Restore access: ${p.name}` : `Revoke access: ${p.name}`, <ReasonForm key="a" danger={!p.disabled} lead={p.disabled ? `${p.name} will be able to sign in again.` : `${p.name} is signed out and cannot sign in until access is restored. Their entries stay on every record.`} submit={p.disabled ? 'Restore access' : 'Revoke access'} run={(a, r) => a.setAccess(p.id, !p.disabled, r)} onDone={done} onCancel={close} />],
    password: p => [`Set a password: ${p.name}`, <PasswordForm key="p" id={p.id} name={p.name} onDone={done} onCancel={close} />],
    notify: p => [`Notifications: ${p.name}`, <AlertForm key="n" person={p} onDone={done} onCancel={close} />],
  }
  const [title, body] = ask ? forms[ask.kind](ask.p) : ['', null]
  return <div className="page admin" data-testid="screen-staff"><div className="page-head"><h1 className="title" ref={h}>Staff</h1><p>Who can sign in, and who can be chosen for alerts.</p></div>
    <div className="admin-in"><div>{list.status === 'error' ? <LoadProblem error={list.error} reload={list.reload} /> : !list.data ? <Loading what="staff" /> : <ul className="people">{list.data.map(p => <li key={p.id} className={cx(p.disabled && 'is-off')}><div className="people-who"><h2>{p.name}{p.id === actor?.id && <span>You</span>}</h2><p>{ROLE_LABEL[p.role]}, {p.email}</p></div><p className="people-state"><b>{p.disabled ? 'Access revoked' : 'Can sign in'}</b><span>{!p.notify ? 'Not chosen for alerts' : p.hasDestination ? 'Can be chosen for alerts' : 'Alerts allowed, no number stored'}</span></p>
      <div className="job-acts">{p.id === actor?.id ? <p className="soft">You cannot revoke your own access.</p> : <button type="button" className="btn-quiet" data-testid="staff-access" data-staff={p.id} onClick={() => setAsk({ p, kind: 'access' })}>{p.disabled ? 'Restore' : 'Revoke'}<span className="sr"> access for {p.name}</span></button>}<button type="button" className="btn-quiet" onClick={() => setAsk({ p, kind: 'notify' })}>{p.notify ? 'Stop alerts' : 'Allow alerts'}<span className="sr"> for {p.name}</span></button><button type="button" className="btn-quiet" onClick={() => setAsk({ p, kind: 'password' })}>Password<span className="sr"> for {p.name}</span></button></div></li>)}</ul>}</div>
      <aside className="admin-side"><section><h2>Add a paravet</h2><StaffForm onDone={list.reload} /></section></aside></div>
    <Dialog open={!!ask} onClose={close} title={title} className="sheet">{body}</Dialog></div>
}

export function Audit() {
  const h = useScreen('Security log'), [page, setPage] = useState(1), list = useRead(a => a.adminAudit(page), [page], { live: true })
  return <div className="page admin" data-testid="screen-audit"><div className="page-head"><h1 className="title" ref={h}>Security log</h1><p>Staff and sign-in events. Changes to an animal are in that animal&apos;s own history.</p></div>
    {list.status === 'error' ? <LoadProblem error={list.error} reload={list.reload} /> : !list.data ? <Loading what="the security log" /> : <>
      {!list.data.items.length && <p className="soft">Nothing is recorded yet.</p>}
      <ol className="log">{list.data.items.map((a, i, all) => { const day = dayOf(a.at), first = !i || dayOf(all[i - 1].at) !== day; return <li key={a.id} className={cx(first && 'is-first')}><p className="log-day">{first && dayWord(day)}</p><p className="log-time">{fmtTime(a.at)}</p><div><h2>{a.operation}{a.subject ? `: ${a.subject}` : ''}</h2><p>By {a.actor}{a.role ? `, ${ROLE_LABEL[a.role].toLowerCase()}` : ''}</p>{a.changes.map((c, k) => <p key={k}>{c.redacted ? `${FIELD_LABEL[c.field] ?? c.field} changed. The value is not kept here.` : `${FIELD_LABEL[c.field] ?? c.field}: ${[c.from, c.to].filter(x => x != null).join(' to ')}`}</p>)}{a.reason && <p>Reason: {a.reason}</p>}</div></li> })}</ol>
      <Pager page={list.data.page} pages={list.data.pages} set={setPage} /></>}</div>
}
