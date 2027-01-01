import { useEffect, useRef, useState } from 'react'
import { display, FIELD_LABEL, fmtDayLong, ROLE_LABEL, typeLabel, type Case, type CaseType } from '../model'
import { AdmitField, bring, cx, go, Link, Portrait, Problem, useAdmission, useApp, useMedia, useRoute, useScreen, type Admission } from '../kit'
import { Dot } from './parts'
import { plural } from './route'

/* Four stops, opened in place. A finished stop closes to what was entered, which is also the summary. */
export function Admit() {
  const { query } = useRoute(), a = useAdmission(query.get('type') === 'abc' ? 'abc' : 'ipd-opd'), h = useScreen('Admit an animal'), { role } = useApp(), side = useMedia('(min-width: 1000px)'), [step, setStep] = useState(0), [reached, setReached] = useState(0), form = useRef<HTMLFormElement>(null), moved = useRef(false)
  useEffect(() => { if (!moved.current) return; moved.current = false; const el = form.current?.querySelector<HTMLElement>('.is-open h2'); el?.focus({ preventScroll: true }); bring(el?.closest('.st'), 'start', 'smooth') }, [step])
  const show = (i: number) => { moved.current = true; setStep(i) }
  const toProblem = () => setTimeout(() => { const f = form.current?.querySelector<HTMLElement>('[aria-invalid=true], .has-error input, .has-error textarea'); f?.focus({ preventScroll: true }); bring(f, 'center') }, 40)
  const last = step === a.sections.length - 1, busy = a.write.state === 'saving'
  const next = () => { if (a.check(a.sections[step].fields).length) { toProblem(); return } setReached(r => Math.max(r, step + 1)); show(step + 1) }
  const submit = async () => { const r = await a.submit(); if (r.failed.length) { const i = a.sections.findIndex(s => s.fields.some(f => r.failed.includes(f))); if (i >= 0 && i !== step) setStep(i); toProblem() } }
  if (a.done) return <Done record={a.done.record} replayed={a.done.replayed} again={() => { a.restart(); setStep(0); setReached(0); scrollTo({ top: 0 }) }} />
  const failed = a.sections[step].fields.filter(f => a.errors[f])
  return <div className="page admit" data-testid="screen-admit"><div className="page-head"><h1 className="title" ref={h}>Admit an animal</h1></div>
    <div className="admit-in"><form ref={form} noValidate onSubmit={e => { e.preventDefault(); if (last) void submit(); else next() }}>
      <fieldset className="admit-type"><legend>What kind of episode is this?</legend>{([['ipd-opd', 'Illness or injury', 'IPD/OPD, recorded by name'], ['abc', 'Sterilisation', 'ABC, recorded by token']] as [CaseType, string, string][]).map(([v, l, x]) => <label key={v} data-testid={'admit-type-' + v} className={cx(a.type === v && 'is-on')}><input type="radio" name="type" checked={a.type === v} onChange={() => { a.setType(v); setStep(0); setReached(0) }} /><span><b>{l}</b>{x}</span></label>)}</fieldset>
      <ol className="route admit-route">{a.sections.map((s, i) => { const open = i === step, done = !open && i < reached && a.sectionState(s.id) === 'complete'
        return <li key={s.id} className={cx('st', open ? 'is-here is-open' : done ? 'is-done' : 'is-wait')} aria-current={open ? 'step' : undefined}><Dot mark={done ? 'done' : 'day'} here={open} />
          {open ? <div className="stop"><h2 tabIndex={-1}>{s.title}</h2>
            {failed.length > 0 && <div className="fix" role="alert"><strong>{failed.length === 1 ? 'One field needs attention' : `${failed.length} fields need attention`}</strong><ul>{failed.map(f => <li key={f}>{a.errors[f]}</li>)}</ul></div>}
            {s.id === 'care' && a.restricted.length > 0 && <p className="soft">A doctor adds remarks, prescription, surgery time and vaccination date later.</p>}
            <div className="admit-fields">{s.fields.map(f => <AdmitField key={f} a={a} name={f} {...(f === 'age' && a.type !== 'abc' && { label: 'Age in years', hint: '' })} {...(f === 'kennelCluster' && a.type === 'abc' && { hint: 'KL-123 for a kennel, CL-456 for a cluster' })} />)}</div>
            {last && <p className="sev">Severity will be set to <strong>{a.severity}</strong>{a.type === 'abc' ? ' for an ABC episode' : ', from the conditions you marked'}. A doctor can change it.</p>}
            {a.step && <p role="status" className="soft">{a.step[0] < a.step[1] ? `Uploading photo ${a.step[0] + 1} of ${a.step[1]}` : 'Saving the admission'}</p>}
            <Problem write={a.write.error?.code === 'VALIDATION_FAILED' && Object.keys(a.write.error.details.fields ?? {}).length ? { ...a.write, error: null } : a.write} onRetry={() => void submit()} />
            <div className="admit-go">{i > 0 && <button type="button" className="btn-quiet" onClick={() => show(i - 1)}>Back</button>}{last ? <button className="btn" data-testid="admit-submit" disabled={busy || a.write.wait > 0}>{busy ? 'Admitting' : `Admit ${title(a) || 'this animal'}`}</button> : <button className="btn" data-testid="admit-next">Next: {a.sections[i + 1].title.toLowerCase()}</button>}</div></div>
            : <div className="closed-step">{i <= reached ? <button type="button" onClick={() => show(i)}><strong>{s.title}</strong><span>{i < reached ? summary(a, s.fields) : 'Not started'}</span></button> : <p><strong>{s.title}</strong><span>{s.fields.filter(a.required).length ? `${plural(s.fields.filter(a.required).length, 'required field')}` : 'Everything here is optional'}</span></p>}</div>}</li> })}
        <li className="st st-end"><Dot mark="end" /><p>The animal joins the round</p></li></ol></form>
      {side && <aside className="admit-side" aria-label="Record so far"><h2>{title(a) || (a.type === 'abc' ? 'Token not entered' : 'No name yet')}</h2><p>{typeLabel(a.type)}, admitted {fmtDayLong(a.draft.admissionDate)}</p><dl className="pairs">{entered(a, a.sections.flatMap(s => s.fields).filter(f => !['name', 'tokenNumber', 'admissionDate'].includes(f))).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}<div><dt>Severity</dt><dd>{a.severity}, set by the system</dd></div></dl><p className="soft">Still needed: {missing(a) || 'nothing'}.</p><p className="soft">You are admitting as {role === 'admin' ? 'an' : 'a'} {ROLE_LABEL[role!].toLowerCase()}.</p></aside>}
    </div></div>
}
const title = (a: Admission) => a.type === 'abc' ? (a.draft.tokenNumber?.trim() ? 'ABC-' + a.draft.tokenNumber.trim() : '') : a.draft.name?.trim() ?? ''
const value = (a: Admission, f: string) => { const d = a.draft as unknown as Record<string, unknown>; if (f === 'photos') return a.photos.length ? plural(a.photos.length, 'photo') : ''; if (d[f] == null || d[f] === '' || (Array.isArray(d[f]) && !(d[f] as []).length)) return ''; const v = display({ vaccination: { known: false }, bloodTest: { required: false, tests: [] }, health: {}, healthNotes: {}, generalCondition: [], media: [], ...a.draft, caseType: a.type } as unknown as Case, f); return v === 'Not recorded' ? '' : v }
const entered = (a: Admission, fields: string[]): [string, string][] => fields.map(f => [FIELD_LABEL[f], value(a, f)] as [string, string]).filter(x => x[1])
const summary = (a: Admission, fields: string[]) => fields.map(f => value(a, f)).filter(Boolean).join('. ') || 'Nothing entered'
const missing = (a: Admission) => a.sections.flatMap(s => s.fields).filter(f => a.required(f) && !value(a, f)).map(f => (f === 'photos' ? 'a photo' : FIELD_LABEL[f].toLowerCase())).join(', ')
function Done({ record: r, replayed, again }: { record: Case; replayed: boolean; again: () => void }) {
  const h = useScreen('Admitted')
  return <div className="page admit" data-testid="screen-admit"><div className="admit-done" data-testid="admit-done"><Dot mark="done" /><h1 className="title" ref={h}>{r.name} is admitted</h1><p>{replayed ? 'This admission had already been saved, so no second record was made. ' : ''}{typeLabel(r.caseType)}, {fmtDayLong(r.admissionDate)}. Severity {r.severity}. {r.name} is now on today&apos;s round.</p>
    <p className="admit-id"><Portrait record={r} view="body" title={`Photo of ${r.name}`} /></p>
    <div className="k-actions"><button type="button" className="btn" onClick={() => go('/?stop=' + r.id)}>Write today&apos;s note</button><Link to={'/dogs/' + r.id} className="btn-quiet" data-testid="case-link" data-case={r.id}>Open the record</Link><button type="button" className="btn-quiet" onClick={again}>Admit another</button></div></div></div>
}
