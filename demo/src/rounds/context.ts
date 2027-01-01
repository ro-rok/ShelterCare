import { createContext, useContext } from 'react'
import type { Role } from '../../../components/rounds/model/types'
import type { Store } from './engine/store'

export const ROLE_USER: Record<Role, string> = { paravet: 'u-asha', doctor: 'u-ira', admin: 'u-kabir' }
export const DemoContext = createContext<Store | null>(null)
export function useStore() {
  const store = useContext(DemoContext)
  if (!store) throw new Error('DemoContext is missing')
  return store
}
/** Simulates being this person. It is never authentication. */
export function userFor(store: Store, role: Role) {
  store.be(ROLE_USER[role])
  const who = store.state.staff.find(s => s.id === ROLE_USER[role] && !s.disabled)
  return who ? structuredClone(who) : null
}
