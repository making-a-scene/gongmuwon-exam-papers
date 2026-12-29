import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Link,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import {
  Settings as Gear,
  Bookmark,
  BookOpen,
  ChartNoAxesColumnIncreasing,
  ChevronRight,
  ClipboardList,
  GraduationCap,
  House,
  LayoutDashboard,
  Menu,
  Moon,
  NotebookPen,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react'
import Home from './Home'
import { Bank } from './Bank'
import Solve from './Solve'
import { Detail, Notebook, Result, Stats } from './Records'
import { Settings } from './Settings'
import { AppContext } from './context'
import { catalogue, client, question } from './data'
import {
  blankNote,
  startSession,
  type Meta,
  type Session,
  type State,
} from './domain'
import {
  auth,
  repository,
  exchange,
  acknowledge,
  LocalConflict,
  DamagedProfile,
  recoverProfile,
  exportRawProfile,
} from './storage'
import './style.css'
const groups = [
  {
    title: '학습 공간',
    items: [
      ['/', '학습 대시보드', LayoutDashboard],
      ['/bank', '문제은행', BookOpen],
      ['/exam', '모의고사', ClipboardList],
    ],
  },
  {
    title: '나의 학습',
    items: [
      ['/notebook', '오답노트', NotebookPen],
      ['/review', '오늘의 복습', RotateCcw],
      ['/favorites', '즐겨찾기', Bookmark],
      ['/stats', '학습 통계', ChartNoAxesColumnIncreasing],
    ],
  },
] as const
function Workspace({ keyId, email }: { keyId: string; email: string }) {
  const nav = useNavigate(),
    loc = useLocation(),
    [menu, setMenu] = useState(false),
    [msg, setMsg] = useState(''),
    [fatal, setFatal] = useState(''),
    [damaged, setDamaged] = useState(false),
    [s, render] = useState<State | null>(null),
    state = useRef<State | null>(null),
    revision = useRef(0),
    queue = useRef(Promise.resolve()),
    live = useRef(true),
    dirty = useRef(false),
    syncing = useRef(false),
    startLock = useRef(false),
    saveFailed = useRef(false)
  const {
    data: all,
    error,
    refetch,
  } = useQuery({ queryKey: ['catalogue'], queryFn: catalogue })
  const notify = useCallback((v: string) => setMsg(v), [])
  useEffect(() => {
    if (!msg) return
    const timer = setTimeout(() => setMsg(''), 6000)
    return () => clearTimeout(timer)
  }, [msg])
  useEffect(() => {
    live.current = true
    const repo = repository(keyId)
    repo
      .read()
      .then((row) => {
        if (!live.current) return
        state.current = row.data
        revision.current = row.localRev
        dirty.current = row.dirty
        render(row.data)
      })
      .catch((e) => {
        if (!live.current) return
        setDamaged(e instanceof DamagedProfile)
        setFatal(
          e instanceof DamagedProfile
            ? e.message
            : '학습 저장소를 열 수 없습니다. 브라우저 저장 공간을 확인하세요.',
        )
      })
    return () => {
      live.current = false
    }
  }, [keyId, notify])
  const generation = useRef(0)
  const persisted = useRef<State | null>(null)
  const update = useCallback(
    (fn: (s: State) => State) => {
      if (!state.current || saveFailed.current) return
      const version = generation.current
      const next = fn(state.current)
      state.current = next
      dirty.current = true
      queue.current = queue.current
        .then(async () => {
          if (saveFailed.current || version !== generation.current) return
          const latest = state.current!
          if (persisted.current === latest) return
          const row = await repository(keyId).write(latest, revision.current)
          persisted.current = latest
          revision.current = row.localRev
          if (live.current) render(latest)
        })
        .catch(async (e) => {
          if (e instanceof LocalConflict) {
            generation.current++
            saveFailed.current = true
            let latest
            try {
              latest = await repository(keyId).read()
            } catch (cause) {
              setDamaged(cause instanceof DamagedProfile)
              setFatal(
                cause instanceof DamagedProfile
                  ? cause.message
                  : '최신 학습 기록을 불러오지 못했습니다.',
              )
              return
            }
            saveFailed.current = false
            if (live.current) {
              state.current = latest.data
              revision.current = latest.localRev
              dirty.current = latest.dirty
              render(latest.data)
              notify(
                '다른 탭의 최신 기록을 불러왔습니다. 방금 변경한 항목을 확인하세요.',
              )
            }
            return
          }
          saveFailed.current = true
          setFatal(e.message)
        })
    },
    [keyId, notify],
  )
  const synchronize = useCallback(
    async (pull = false) => {
      if (keyId === 'local' || syncing.current) return
      syncing.current = true
      try {
        await queue.current
        let sent = await repository(keyId).read()
        if (sent.localRev !== revision.current)
          throw Error('다른 탭의 변경이 있습니다. 새로고침하세요.')
        if (pull) sent = { ...sent, dirty: false }
        const remote = await exchange(keyId, sent)
        if (!live.current) return
        const job = queue.current.then(async () => {
          const before = state.current
          const next = await acknowledge(keyId, sent, remote, revision.current)
          revision.current = next.localRev
          if (live.current && before === state.current) {
            state.current = next.data
            render(next.data)
            dirty.current = next.dirty
          }
        })
        queue.current = job.catch(() => {})
        await job
      } finally {
        syncing.current = false
      }
    },
    [keyId],
  )
  useEffect(() => {
    if (keyId === 'local' || !s) return
    const refresh = () => {
      if (navigator.onLine) synchronize().catch((e) => notify(e.message))
    }
    refresh()
    window.addEventListener('online', refresh)
    const timer = setInterval(() => {
      if (dirty.current && navigator.onLine)
        synchronize().catch((e) => notify(e.message))
    }, 15000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', refresh)
    }
  }, [keyId, !!s, synchronize, notify])
  const edit = useCallback(
    (id: string, fn: (x: Session) => Session) =>
      update((old) => ({
        ...old,
        sessions: old.sessions.map((x) => (x.id === id ? fn(x) : x)),
      })),
    [update],
  )
  useEffect(() => {
    document.documentElement.dataset.theme = s?.settings.dark ? 'dark' : 'light'
  }, [s?.settings.dark])
  useEffect(() => {
    setMenu(false)
    window.scrollTo(0, 0)
  }, [loc.pathname])
  const name =
    groups
      .flatMap((g) => [...g.items])
      .find((v) => v[0] === loc.pathname)?.[1] ??
    (loc.pathname === '/settings'
      ? '설정'
      : loc.pathname.startsWith('/result')
        ? '채점 결과'
        : loc.pathname.startsWith('/question')
          ? '문항 상세'
          : '문제 풀이')
  useEffect(() => {
    document.title = name + ' · 기출연구실'
  }, [name])
  async function start(
    qs: Meta[],
    title: string,
    mode: Session['mode'] = 'study',
    limit = 0,
    shuffle = s?.settings.shuffle ?? false,
  ) {
    if (!qs.length) {
      notify('현재 조건에 해당하는 문항이 없습니다.')
      return
    }
    if (startLock.current) return
    startLock.current = true
    try {
      const session = startSession(
        title,
        await Promise.all(qs.map(question)),
        mode,
        shuffle,
        limit,
      )
      update((v) => ({ ...v, sessions: [session, ...v.sessions] }))
      await queue.current
      nav('/solve/' + session.id)
    } catch {
      notify('문항을 준비하지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.')
    } finally {
      startLock.current = false
    }
  }
  if (fatal || error)
    return (
      <div className="empty">
        <h2>{fatal || '문제은행을 열 수 없습니다.'}</h2>
        {damaged && (
          <div className="inline">
            <button
              className="secondary"
              onClick={() =>
                exportRawProfile(keyId).catch(() =>
                  setFatal('원본 백업을 저장할 수 없습니다.'),
                )
              }
            >
              원본 기록 내려받기
            </button>
            <button
              className="primary"
              onClick={async () => {
                try {
                  const row = await recoverProfile(keyId)
                  saveFailed.current = false
                  state.current = row.data
                  revision.current = row.localRev
                  dirty.current = row.dirty
                  render(row.data)
                  setDamaged(false)
                  setFatal('')
                  notify(
                    '원본을 보관하고 읽을 수 있는 학습 기록을 복구했습니다.',
                  )
                } catch {
                  setFatal(
                    '복구를 완료하지 못했습니다. 브라우저 저장 공간을 확인하세요.',
                  )
                }
              }}
            >
              원본 보관 후 복구
            </button>
          </div>
        )}
        <button
          className="primary"
          onClick={() => (fatal ? location.reload() : refetch())}
        >
          다시 불러오기
        </button>
      </div>
    )
  if (!s || !all) return <div className="empty">학습 공간을 불러오는 중…</div>
  return (
    <AppContext.Provider
      value={{
        s,
        all,
        keyId,
        email,
        update,
        edit,
        note: (id, p) =>
          update((v) => ({
            ...v,
            notes: {
              ...v.notes,
              [id]: { ...(v.notes[id] ?? blankNote()), ...p },
            },
          })),
        notify,
        start,
        synchronize,
      }}
    >
      <div className="shell">
        {menu && (
          <button
            className="scrim"
            onClick={() => setMenu(false)}
            aria-label="메뉴 닫기"
          />
        )}
        <aside className={'sidebar ' + (menu ? 'opened' : '')}>
          <Link to="/" className="brand">
            <img src="/icon.svg" alt="" />
            기출연구실
          </Link>
          <nav>
            {groups.map((g) => (
              <div className="nav-group" key={g.title}>
                <small>{g.title}</small>
                {g.items.map(([path, t, I]) => (
                  <NavLink key={path} end to={path}>
                    <I size={19} />
                    {t}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <NavLink to="/settings">
              <Gear size={19} />
              설정
            </NavLink>
            <div className="profile">
              <span>
                <GraduationCap size={21} />
              </span>
              <div>
                <b>{email || '개인 학습자'}</b>
                <small>
                  <i />
                  {keyId === 'local' ? '로컬 모드' : '계정 연결됨'}
                </small>
              </div>
            </div>
          </div>
        </aside>
        <div className="main">
          <header>
            <button
              className="mobile"
              aria-label="메뉴 열기"
              onClick={() => setMenu(true)}
            >
              <Menu />
            </button>
            <div className="crumb">
              <House size={16} />
              <ChevronRight size={13} />
              <b>{name}</b>
            </div>
            <div className="header-right">
              <span>
                <i />
                {keyId === 'local' ? '로컬 학습 공간' : '개인 학습 공간'}
              </span>
              <button
                aria-label="테마 전환"
                onClick={() =>
                  update((v) => ({
                    ...v,
                    settings: { ...v.settings, dark: !v.settings.dark },
                  }))
                }
              >
                {s.settings.dark ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            </div>
          </header>
          <main>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/bank" element={<Bank key="bank" />} />
              <Route path="/exam" element={<Bank key="exam" />} />
              <Route path="/solve/:id" element={<Solve />} />
              <Route path="/result/:id" element={<Result />} />
              <Route path="/question/:id" element={<Detail />} />
              {['notebook', 'favorites', 'review'].map((p) => (
                <Route key={p} path={'/' + p} element={<Notebook key={p} />} />
              ))}
              <Route path="/stats" element={<Stats />} />
              <Route path="/settings" element={<Settings />} />
              <Route
                path="*"
                element={<Link to="/">학습 대시보드로 돌아가기</Link>}
              />
            </Routes>
          </main>
        </div>
      </div>
      {msg && (
        <div role="status" className="toast">
          {msg}
          <button onClick={() => setMsg('')} aria-label="닫기">
            <X size={14} />
          </button>
        </div>
      )}
    </AppContext.Provider>
  )
}
function App() {
  const [identity, set] = useState<{ keyId: string; email: string } | null>(
    auth ? null : { keyId: 'local', email: '' },
  )
  useEffect(() => {
    if (!auth) return
    const { data } = auth.auth.onAuthStateChange((_e, session) =>
      set({
        keyId: session?.user.id ?? 'local',
        email: session?.user.email ?? '',
      }),
    )
    return () => data.subscription.unsubscribe()
  }, [])
  return identity ? (
    <Workspace key={identity.keyId} {...identity} />
  ) : (
    <p>계정을 확인하는 중…</p>
  )
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .catch(() => {})
