import { createContext, useContext } from 'react'
import { type Meta, type State, type Session, type Note } from './domain'
export interface Workspace {
  all: Meta[]
  s: State
  keyId: string
  email: string
  update: (fn: (s: State) => State) => void
  note: (id: string, patch: Partial<Note>) => void
  edit: (id: string, fn: (s: Session) => Session) => void
  start: (
    qs: Meta[],
    title: string,
    mode?: Session['mode'],
    limit?: number,
    shuffle?: boolean,
  ) => Promise<void>
  notify: (s: string) => void
  synchronize: (pull?: boolean) => Promise<void>
}
export const AppContext = createContext<Workspace | null>(null)
export const useLab = () => useContext(AppContext)!
