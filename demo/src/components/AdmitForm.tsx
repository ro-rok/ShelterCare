import { useState } from 'react'

interface Props {
  disabled: boolean
  onAdmit(input: { caseType: 'abc' | 'ipd-opd'; name: string; tokenNumber?: string; age?: number; gender?: 'male' | 'female'; identificationMark?: string; conditions: string[] }): void
}

export default function AdmitForm({ disabled, onAdmit }: Props) {
  const [open, setOpen] = useState(false)
  const [caseType, setCaseType] = useState<'abc' | 'ipd-opd'>('ipd-opd')
  const [name, setName] = useState('')
  const [token, setToken] = useState('')
  const [age, setAge] = useState('')
  const [gender, setGender] = useState<'male' | 'female'>('female')
  const [mark, setMark] = useState('')
  const [conditions, setConditions] = useState('')

  if (!open) return <button type="button" className="primary" disabled={disabled} onClick={() => setOpen(true)}>Admit synthetic animal</button>

  const submit = () => {
    onAdmit({
      caseType, name, tokenNumber: token || undefined, age: age ? Number(age) : undefined, gender,
      identificationMark: mark || undefined, conditions: conditions.split(',').map(item => item.trim()).filter(Boolean),
    })
    setOpen(false); setName(''); setToken(''); setAge(''); setMark(''); setConditions('')
  }

  return (
    <section className="panel">
      <h3>Synthetic admission</h3>
      <div className="form-grid">
        <label>Case type<select value={caseType} onChange={e => setCaseType(e.target.value as 'abc' | 'ipd-opd')}><option value="ipd-opd">IPD/OPD</option><option value="abc">ABC</option></select></label>
        <label>Name<input value={name} onChange={e => setName(e.target.value)} placeholder="Synthetic animal" /></label>
        <label>ABC token<input value={token} onChange={e => setToken(e.target.value)} placeholder="ABC-0000" /></label>
        <label>Age<input value={age} type="number" min="0" max="40" onChange={e => setAge(e.target.value)} /></label>
        <label>Gender<select value={gender} onChange={e => setGender(e.target.value as 'male' | 'female')}><option value="female">Female</option><option value="male">Male</option></select></label>
        <label>Conditions<input value={conditions} onChange={e => setConditions(e.target.value)} placeholder="CKD, Fracture" /></label>
        <label className="wide">Identification mark<input value={mark} onChange={e => setMark(e.target.value)} placeholder="Synthetic identifying description" /></label>
      </div>
      <div className="button-row">
        <button type="button" className="primary" onClick={submit}>Create</button>
        <button type="button" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </section>
  )
}
