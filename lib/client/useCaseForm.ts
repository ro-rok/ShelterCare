import { useEffect, useState } from 'react'
import { sameValue } from '../domain/compare'
import { CREATE_FIELDS, UPDATE_FIELDS } from '../domain/fields'
import { shelterDay } from '../domain/calendar'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Values = Record<string, any>

/** Only what may be set when admitting a case. */
export function createPayload(data: Values): Values {
  return Object.fromEntries(CREATE_FIELDS.filter(field => data[field] !== undefined).map(field => [field, data[field]]))
}

/** Only what the user changed, plus the version the edit was based on. */
export function updatePayload(base: Values, data: Values): Values {
  const changed = UPDATE_FIELDS.filter(field => !sameValue(base[field], data[field]))
  return {
    expectedVersion: base.version ?? 0,
    ...Object.fromEntries(changed.map(field => [field, data[field] ?? null])),
  }
}

/** Value for <input type="date">. */
export function dateInput(value: unknown): string {
  if (!value) return ''
  const date = new Date(value as string)
  return Number.isNaN(date.getTime()) ? '' : shelterDay(date)
}

/**
 * Form state plus the server copy it was loaded from. When the server copy changes (a save,
 * a treatment entry, a release) unsaved edits are kept on top of the new version.
 */
export function useCaseForm<T extends object>(defaults: T, initial?: Partial<T>) {
  const [state, setState] = useState(() => {
    const base = { ...defaults, ...initial } as Values
    return { base, data: base }
  })

  useEffect(() => {
    if (!initial) return
    setState(current => {
      const base = { ...defaults, ...initial } as Values
      if (current.base._id !== base._id) return { base, data: base }
      const edits = UPDATE_FIELDS.filter(field => !sameValue(current.base[field], current.data[field]))
      return { base, data: { ...base, ...Object.fromEntries(edits.map(field => [field, current.data[field]])) } }
    })
    // `defaults` is a constant for the life of the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial])

  const setData = (next: (previous: T) => T) =>
    setState(current => ({ ...current, data: next(current.data as T) as Values }))

  const rebase = (server: T) => {
    setState(current => {
      const edits = UPDATE_FIELDS.filter(field => !sameValue(current.base[field], current.data[field]))
      return {
        base: server as Values,
        data: { ...(server as Values), ...Object.fromEntries(edits.map(field => [field, current.data[field]])) },
      }
    })
  }

  return { data: state.data as T, base: state.base as T, setData, rebase }
}
