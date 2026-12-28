import { openDB } from 'idb'
import { createClient } from '@supabase/supabase-js'
import { dbSchema, empty, type State } from './domain'
export const auth =
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
    ? createClient(
        import.meta.env.VITE_SUPABASE_URL,
        import.meta.env.VITE_SUPABASE_ANON_KEY,
      )
    : null
const db = openDB('gichul-lab', 1, {
  upgrade(db) {
    db.createObjectStore('profiles')
  },
})
interface RecordState {
  data: State
  rev: number
  dirty: boolean
  localRev: number
  token?: string
}
export interface Repository {
  read(): Promise<RecordState>
  write(data: State, expected: number, token?: string): Promise<RecordState>
}
export function repository(key: string): Repository {
  return {
    async read() {
      return (await db)
        .get('profiles', key)
        .then((v) => v ?? { data: empty(), rev: 0, dirty: false, localRev: 0 })
    },
    async write(data, expected) {
      const tx = (await db).transaction('profiles', 'readwrite')
      const old = await tx.store.get(key)
      if ((old?.localRev ?? 0) !== expected) {
        tx.abort()
        throw Error(
          '다른 탭에서 학습 기록을 변경했습니다. 새로고침 후 계속하세요.',
        )
      }
      const row = {
        data,
        token: crypto.randomUUID(),
        dirty: true,
        rev: old?.rev ?? 0,
        localRev: expected + 1,
      }
      await tx.store.put(row, key)
      await tx.done
      return row
    },
  }
}
export const localData = async () => (await repository('local').read()).data

// Keep network latency outside the local transaction queue. Only the final
// revision comparison and acknowledgement need an IndexedDB write lock.
const known = new Map<string, { revision: number; data: State }>()
function changed<T>(old: Record<string, T>, next: Record<string, T>) {
  return Object.fromEntries(
    Object.entries(next).filter(
      ([id, v]) => JSON.stringify(v) !== JSON.stringify(old[id]),
    ),
  )
}
function cloudRepository(key: string): Repository {
  async function request(
    expected: number,
    payload: Partial<State> | null,
    token?: string,
  ) {
    if (!auth) throw Error('계정 연결이 필요합니다.')
    const { data, error } = await auth
      .rpc('study_sync', {
        expected,
        profile_id: key,
        payload,
        request_id: token ?? null,
        compact: payload !== null,
      })
      .abortSignal(AbortSignal.timeout(15000))
    if (error)
      throw Error(
        error.message.includes('revision_conflict')
          ? '기기 간 변경이 겹쳤습니다. 이 기기의 기록을 내보낸 후 서버 기록을 불러오세요.'
          : '동기화에 실패했습니다. 연결을 확인하세요.',
      )
    return data
  }
  return {
    async read() {
      const result = await request(0, null)
      return {
        data: dbSchema.parse(result.payload ?? empty()),
        rev: result.revision,
        localRev: 0,
        dirty: false,
      }
    },
    async write(data, rev, token?: string) {
      const prev = known.get(key)
      let delta: Partial<State> = data
      if (prev?.revision === rev) {
        const old = Object.fromEntries(prev.data.sessions.map((s) => [s.id, s]))
        delta = {
          ...data,
          sessions: Object.values(
            changed(
              old,
              Object.fromEntries(data.sessions.map((s) => [s.id, s])),
            ),
          ),
          notes: changed(prev.data.notes, data.notes),
          presets: changed(prev.data.presets, data.presets),
        }
      }
      const result = await request(rev, delta, token)
      return { data, rev: result.revision, localRev: 0, dirty: false }
    },
  }
}
export async function exchange(key: string, row: RecordState) {
  const remote = cloudRepository(key)
  return row.dirty ? remote.write(row.data, row.rev, row.token) : remote.read()
}
export async function acknowledge(
  key: string,
  sent: RecordState,
  result: RecordState,
  expectedLocal: number,
) {
  const tx = (await db).transaction('profiles', 'readwrite')
  const old: RecordState = (await tx.store.get(key)) ?? sent
  if (
    old.localRev !== expectedLocal ||
    (!sent.dirty && old.localRev !== sent.localRev)
  ) {
    tx.abort()
    throw Error('동기화 중 기록이 변경됐습니다. 다시 불러오세요.')
  }
  const newer = old.localRev !== sent.localRev
  const next = {
    ...old,
    data: newer ? old.data : result.data,
    rev: result.rev,
    dirty: newer,
    localRev: old.localRev + 1,
  }
  await tx.store.put(next, key)
  await tx.done
  known.set(key, { revision: result.rev, data: result.data })
  return next
}
