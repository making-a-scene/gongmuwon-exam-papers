import { openDB } from 'idb'
import { createClient } from '@supabase/supabase-js'
import { dbSchema, empty, blankNote, type State } from './domain'
export const auth =
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
    ? createClient(
        import.meta.env.VITE_SUPABASE_URL,
        import.meta.env.VITE_SUPABASE_ANON_KEY,
      )
    : null
const connect = () =>
  openDB('gichul-lab', undefined, {
    upgrade(db) {
      db.createObjectStore('profiles')
    },
  })
let connection: ReturnType<typeof connect> | undefined
function database() {
  return (connection ??= connect().catch((error) => {
    connection = undefined
    throw error
  }))
}
export class LocalConflict extends Error {}
export class DamagedProfile extends Error {}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

// Early local profiles can lack the wrapper revision or newly added optional
// settings. Preserve their sessions and validate before allowing any write.
function decodeProfile(raw: unknown): RecordState {
  if (raw === undefined)
    return { data: empty(), rev: 0, dirty: false, localRev: 0 }
  if (!raw || typeof raw !== 'object')
    throw Error('학습 기록 형식을 확인할 수 없습니다.')
  const wrapper = 'data' in raw ? raw : null
  const value = wrapper ? wrapper.data : raw
  if (
    !value ||
    typeof value !== 'object' ||
    !('version' in value) ||
    value.version !== 1 ||
    !('sessions' in value)
  )
    throw Error('지원하지 않는 학습 기록 형식입니다.')
  const defaults = empty()
  const parsed = dbSchema.safeParse({
    ...defaults,
    ...value,
    settings: {
      ...defaults.settings,
      ...('settings' in value && typeof value.settings === 'object'
        ? value.settings
        : {}),
    },
  })
  if (!parsed.success)
    throw new DamagedProfile(
      '일부 학습 기록을 읽을 수 없습니다. 원본을 백업하고 읽을 수 있는 기록으로 열 수 있습니다.',
    )
  const meta = wrapper as Partial<RecordState> | null
  return {
    data: parsed.data,
    rev: meta?.rev ?? 0,
    localRev: meta?.localRev ?? 0,
    dirty: meta?.dirty ?? true,
    token: meta?.token,
  }
}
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
      return (await database()).get('profiles', key).then(decodeProfile)
    },
    async write(data, expected) {
      const tx = (await database()).transaction('profiles', 'readwrite')
      const old = await tx.store.get(key)
      if ((old?.localRev ?? 0) !== expected) {
        throw new LocalConflict(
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
// Recovery is only offered for recognized v1 data. Archive and repair share
// one transaction so an interrupted recovery always leaves an intact original.
export async function recoverProfile(key: string) {
  const tx = (await database()).transaction('profiles', 'readwrite')
  const raw = await tx.store.get(key)
  try {
    return decodeProfile(raw)
  } catch (e) {
    if (!(e instanceof DamagedProfile)) throw e
  }
  const outer = object(raw),
    value = object(outer.data ?? raw),
    recovered = empty()
  for (const entry of Array.isArray(value.sessions) ? value.sessions : []) {
    const session = dbSchema.shape.sessions.element.safeParse(entry)
    if (session.success) recovered.sessions.push(session.data)
  }
  for (const [id, n] of Object.entries(object(value.notes))) {
    const note = dbSchema.shape.notes.safeParse({
      [id]: { ...blankNote(), ...object(n) },
    })
    if (note.success) Object.assign(recovered.notes, note.data)
  }
  for (const [name, v] of Object.entries(object(value.presets))) {
    const preset = dbSchema.shape.presets.safeParse({ [name]: v })
    if (preset.success) Object.assign(recovered.presets, preset.data)
  }
  for (const [k, v] of Object.entries(object(value.settings))) {
    const settings = dbSchema.shape.settings.safeParse({
      ...recovered.settings,
      [k]: v,
    })
    if (settings.success) recovered.settings = settings.data
  }
  const row = {
    data: recovered,
    localRev: (Number(outer.localRev) || 0) + 1,
    rev: Number(outer.rev) || 0,
    dirty: outer.dirty !== false,
    token: crypto.randomUUID(),
  }
  await tx.store.put(raw, 'recovery:' + key + ':' + crypto.randomUUID())
  await tx.store.put(row, key)
  await tx.done
  return row
}
function archives(key: string) {
  const prefix = 'recovery:' + key + ':'
  return IDBKeyRange.bound(prefix, prefix + '\uffff')
}
export async function archiveCount(key: string) {
  return (await database()).count('profiles', archives(key))
}
export async function exportRawProfile(key: string, archived = false) {
  const db = await database()
  const raw = archived
    ? await db.getAll('profiles', archives(key))
    : await db.get('profiles', key)
  const a = document.createElement('a')
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(raw)], { type: 'application/json' }),
  )
  a.href = url
  a.download = '기출연구실-복구전-기록.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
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
  const tx = (await database()).transaction('profiles', 'readwrite')
  const old: RecordState = decodeProfile(await tx.store.get(key))
  if (
    old.localRev !== expectedLocal ||
    (!sent.dirty && old.localRev !== sent.localRev)
  ) {
    throw new LocalConflict('동기화 중 기록이 변경됐습니다. 다시 불러오세요.')
  }
  if (!old.dirty && old.rev === result.rev && !sent.dirty) {
    known.set(key, { revision: result.rev, data: result.data })
    return old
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
