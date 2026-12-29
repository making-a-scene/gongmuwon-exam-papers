import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Clock3,
  Maximize,
  Pause,
  Play,
  Redo2,
  Undo2,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { useLab } from './context'
import {
  addTime,
  blankNote,
  duration,
  grade,
  grouped,
  history,
  related,
  type Item,
  type Question,
  type Stroke,
} from './domain'
import { question } from './data'
import { InkBlock, type Tool } from './components/InkBlock'
import { Toggle } from './components/Toggle'
export const warning = (w: string) =>
  ({
    PROVISIONAL_ANSWER: '잠정 정답',
    EMPTY_CELL: '원본 빈 셀',
    MULTI_ANSWER: '복수 정답 인정',
  })[w] ?? w
export default function Solve() {
  const id = useParams().id!,
    { s, all, edit, update, note, start, notify } = useLab(),
    nav = useNavigate(),
    session = s.sessions.find((x) => x.id === id),
    item = session?.items[session.index],
    meta = all.find((q) => q.id === item?.id)
  const { data: q, error } = useQuery({
    queryKey: ['q', meta?.id],
    queryFn: () => question(meta!),
    enabled: !!meta,
  })
  const [confirm, setConfirm] = useState(false),
    [tools, showTools] = useState(false),
    [focus, setFocus] = useState(false),
    [tool, setTool] = useState<Tool>('off'),
    [hidden, hide] = useState(false),
    [redo, setRedo] = useState<Stroke[][]>([]),
    [undo, setUndo] = useState<Stroke[][]>([])
  const n = s.notes[item?.id ?? ''] ?? blankNote()
  const finishRef = useRef(false)
  const penPointer = useRef<number | null>(null)
  const change = (fn: (i: Item) => Item) =>
    edit(id, (x) => ({
      ...x,
      items: x.items.map((v) => (v.id === item?.id ? fn(v) : v)),
    }))
  const finish = useCallback(async () => {
    if (!session || finishRef.current) return
    finishRef.current = true
    try {
      const qs = await Promise.all(
        session.items.map((i) => question(all.find((m) => m.id === i.id)!)),
      )
      edit(id, (x) => ({
        ...x,
        finished: new Date().toISOString(),
        paused: true,
        items: x.items.map((i, k) => grade(i, qs[k])),
      }))
      nav('/result/' + id, { replace: true })
    } catch {
      notify('채점 자료를 읽을 수 없습니다. 다시 시도하세요.')
    } finally {
      finishRef.current = false
    }
  }, [session, all, id, edit, nav, notify])
  const active =
    !!q && !!session && !session.paused && !session.finished && !item?.graded
  useEffect(() => {
    if (!active || !item) return
    let last = document.hidden ? 0 : performance.now()
    const flush = () => {
      const now = performance.now(),
        delta = last ? Math.max(0, now - last) : 0
      last = document.hidden ? 0 : now
      if (delta)
        edit(id, (x) => ({
          ...x,
          items: x.items.map((v) => (v.id === item.id ? addTime(v, delta) : v)),
        }))
    }
    const timer = setInterval(flush, 1000)
    document.addEventListener('visibilitychange', flush)
    window.addEventListener('pagehide', flush)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', flush)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [id, item?.id, active, edit])
  const total = session?.items.reduce((a, i) => a + i.ms, 0) ?? 0
  useEffect(() => {
    if (session?.limit && !session.finished && total >= session.limit)
      void finish()
  }, [session, total, finish])
  useEffect(() => {
    setUndo([])
    setRedo([])
  }, [item?.id])
  useEffect(() => {
    document.body.classList.toggle('focus', focus)
    return () => document.body.classList.remove('focus')
  }, [focus])
  function select(a: number) {
    if (!item?.graded && !session?.paused)
      change((i) => ({
        ...i,
        answer: i.answer === a ? null : a,
        eliminated: i.eliminated.filter((x) => x !== a),
      }))
  }
  function move(by: number) {
    edit(id, (x) => ({
      ...x,
      index: Math.min(x.items.length - 1, Math.max(0, x.index + by)),
    }))
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        !session ||
        session.paused ||
        confirm ||
        /INPUT|TEXTAREA|SELECT|BUTTON/.test(
          (e.target as HTMLElement).tagName,
        ) ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return
      if (/^[1-5]$/.test(e.key)) {
        const a = item?.order[+e.key - 1]
        if (a) select(a)
      }
      if (e.key === 'ArrowRight') move(1)
      if (e.key === 'ArrowLeft') move(-1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (!session || !item || !meta)
    return (
      <p>
        학습 세션을 찾을 수 없습니다. <Link to="/">홈으로</Link>
      </p>
    )
  if (session.finished) return <Link to={'/result/' + id}>채점 결과 보기</Link>
  if (error) return <p>문항 파일을 읽을 수 없습니다. 연결 후 새로고침하세요.</p>
  if (!q) return <p>문항 불러오는 중…</p>
  const patchInk = (ink: Stroke[]) => {
    setUndo([...undo, n.ink])
    setRedo([])
    note(item.id, { ink })
  }
  const block = (
    b: Question['body'][number],
    anchor: string,
    onFingerTap?: () => void,
  ) => (
    <InkBlock
      key={item.id + anchor}
      penPointer={penPointer}
      onFingerTap={onFingerTap}
      block={b}
      anchor={anchor}
      tool={tool}
      strokes={n.ink}
      change={patchInk}
      hidden={hidden}
      font={s.settings.font}
    />
  )
  const action = () => {
    if (session.mode === 'study' && !item.graded) {
      change((i) => grade(i, q))
      return
    }
    if (session.index === session.items.length - 1) setConfirm(true)
    else move(1)
  }
  return (
    <>
      <div className="page-title">
        <div>
          <small className="kicker">
            {session.mode === 'exam' ? '시험 모드' : '학습 모드'}
          </small>
          <h1>{session.title}</h1>
        </div>
        <button
          className="secondary"
          onClick={async () => {
            if (focus) {
              setFocus(false)
              if (document.fullscreenElement)
                await document.exitFullscreen().catch(() => {})
            } else {
              setFocus(true)
              await document.documentElement
                .requestFullscreen?.()
                .catch(() => {})
            }
          }}
        >
          <Maximize size={16} />
          {focus ? '집중 해제' : '집중 모드'}
        </button>
      </div>
      <div className="solver">
        <section className="panel paper">
          <div className="between">
            <strong className="kicker">
              문항 {String(session.index + 1).padStart(2, '0')}{' '}
              <small>/ {session.items.length}</small>
            </strong>
            <div className="inline">
              <Clock3 size={16} />
              {session.limit
                ? '남은 ' + duration(Math.max(0, session.limit - total))
                : duration(total)}
              <button
                aria-label={session.paused ? '재개' : '일시정지'}
                onClick={() => edit(id, (x) => ({ ...x, paused: !x.paused }))}
              >
                {session.paused ? <Play /> : <Pause />}
              </button>
            </div>
          </div>
          {session.paused ? (
            <div className="empty">
              <Pause />
              <h2>학습을 일시정지했습니다</h2>
              <button
                className="primary"
                onClick={() => edit(id, (x) => ({ ...x, paused: false }))}
              >
                다시 시작
              </button>
            </div>
          ) : (
            <>
              {s.settings.source && (
                <p className="muted">
                  {meta.year}년 · {meta.exam} · {q.book}형 {q.number}번
                </p>
              )}
              <div className="question-body">
                {q.body.map(
                  (b, i) =>
                    (b.html || b.images.length > 0) && block(b, 'body' + i),
                )}
              </div>
              <div className="answers">
                {item.order.map((a, k) => {
                  const c = q.choices.find((c) => c.id === a)!
                  return (
                    <div
                      key={a}
                      onClick={(e) => {
                        if (
                          tool === 'off' &&
                          !(e.target as Element).closest('button')
                        )
                          select(a)
                      }}
                      className={
                        'answer ' +
                        (item.answer === a ? 'chosen ' : '') +
                        (item.graded && q.answers.includes(a)
                          ? 'correct '
                          : '') +
                        (item.eliminated.includes(a) ? 'eliminated' : '')
                      }
                    >
                      <button
                        aria-label={k + 1 + '번 선택'}
                        aria-pressed={item.answer === a}
                        disabled={item.graded}
                        onClick={() => select(a)}
                      >
                        <b>{k + 1}</b>
                      </button>
                      <div className="choice-content">
                        {block(c, 'choice' + a, () => select(a))}
                      </div>
                      <button
                        aria-label={k + 1 + '번 선지 소거'}
                        disabled={item.graded}
                        onClick={() =>
                          change((i) => ({
                            ...i,
                            answer: i.answer === a ? null : i.answer,
                            eliminated: i.eliminated.includes(a)
                              ? i.eliminated.filter((v) => v !== a)
                              : [...i.eliminated, a],
                          }))
                        }
                      >
                        <X size={15} />
                      </button>
                    </div>
                  )
                })}
              </div>
              {item.graded ? (
                <div className="feedback">
                  <b>
                    {item.correct ? '정답입니다' : '오답입니다'} · 정답{' '}
                    {q.answers.map((a) => item.order.indexOf(a) + 1).join(', ')}
                    번
                  </b>
                  <p>
                    {meta.unit} › {meta.topic} ·{' '}
                    {warning(meta.warning) || q.source}
                  </p>
                  <button
                    className="link"
                    onClick={() =>
                      start(
                        related(
                          meta,
                          all,
                          grouped(history(s), (i) => i.id),
                        ),
                        '관련 문제 학습',
                      )
                    }
                  >
                    관련 문제 풀기 <ArrowRight size={14} />
                  </button>
                </div>
              ) : (
                <fieldset>
                  <legend>
                    답안 확신도 <small>선택 사항</small>
                  </legend>
                  {['확실함', '헷갈림', '찍음'].map((v) => (
                    <Toggle
                      key={v}
                      active={item.confidence === v}
                      onClick={() =>
                        change((i) => ({
                          ...i,
                          confidence: i.confidence === v ? '' : v,
                        }))
                      }
                    >
                      {v}
                    </Toggle>
                  ))}
                </fieldset>
              )}
              <div className="between">
                <button
                  className="secondary"
                  disabled={!session.index}
                  onClick={() => move(-1)}
                >
                  <ArrowLeft size={16} />
                  이전
                </button>
                <button
                  className="primary"
                  onClick={action}
                  disabled={
                    session.mode === 'study' &&
                    !item.graded &&
                    item.answer === null
                  }
                >
                  {session.mode === 'study' && !item.graded
                    ? '정답 확인'
                    : session.index === session.items.length - 1
                      ? '학습 종료'
                      : '다음 문항'}
                  <ArrowRight size={16} />
                </button>
              </div>
            </>
          )}
        </section>
        <aside className="solver-side">
          <section
            className="panel annotation-panel"
            aria-label="현재 문항 표시와 메모"
          >
            <div className="flags">
              {[
                ['star', '즐겨찾기'],
                ['confused', '헷갈림 표시'],
                ['error', '오류 표시'],
              ].map(([k, t]) => (
                <Toggle
                  key={k}
                  active={!!n[k as keyof typeof n]}
                  onClick={() =>
                    note(item.id, { [k]: !n[k as keyof typeof n] })
                  }
                >
                  {t}
                </Toggle>
              ))}
            </div>
            <label>
              개인 메모
              <textarea
                value={n.note}
                onChange={(e) => note(item.id, { note: e.target.value })}
                placeholder="이 문제에 대한 메모"
              />
            </label>
            <button
              className="link"
              aria-expanded={tools}
              onClick={() => {
                if (tools) setTool('off')
                showTools(!tools)
              }}
            >
              <SlidersHorizontal size={15} />
              보기 및 필기 도구
            </button>
            {tools && (
              <>
                <label>
                  글자 크기
                  <input
                    type="range"
                    min="14"
                    max="32"
                    value={s.settings.font}
                    onChange={(e) =>
                      update((v) => ({
                        ...v,
                        settings: { ...v.settings, font: +e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={s.settings.source}
                    onChange={(e) =>
                      update((v) => ({
                        ...v,
                        settings: { ...v.settings, source: e.target.checked },
                      }))
                    }
                  />
                  출처 표시
                </label>
                <div className="inline">
                  {(['off', 'pen', 'highlighter', 'erase'] as const).map(
                    (v, k) => (
                      <Toggle
                        key={v}
                        active={tool === v}
                        onClick={() => {
                          setTool(v)
                          hide(false)
                        }}
                      >
                        {['선택', '펜', '형광펜', '지우개'][k]}
                      </Toggle>
                    ),
                  )}
                  <button
                    aria-label="실행 취소"
                    disabled={!undo.length}
                    onClick={() => {
                      setRedo([...redo, n.ink])
                      note(item.id, { ink: undo.at(-1)! })
                      setUndo(undo.slice(0, -1))
                    }}
                  >
                    <Undo2 />
                  </button>
                  <button
                    aria-label="다시 실행"
                    disabled={!redo.length}
                    onClick={() => {
                      setUndo([...undo, n.ink])
                      note(item.id, { ink: redo.at(-1)! })
                      setRedo(redo.slice(0, -1))
                    }}
                  >
                    <Redo2 />
                  </button>
                  <Toggle
                    active={hidden}
                    onClick={() => {
                      hide(!hidden)
                      setTool('off')
                    }}
                  >
                    필기 숨기기
                  </Toggle>
                </div>
              </>
            )}
          </section>
          <section className="panel solver-nav">
            <h2>문항 목록</h2>
            <div
              className="numbers"
              role="region"
              aria-label="문항 번호"
              tabIndex={0}
            >
              {session.items.map((i, k) => (
                <button
                  key={i.id}
                  className={
                    (k === session.index ? 'current ' : '') +
                    (i.answer !== null ? 'answered' : '')
                  }
                  onClick={() => edit(id, (x) => ({ ...x, index: k }))}
                >
                  {k + 1}
                </button>
              ))}
            </div>
            <button className="secondary" onClick={() => setConfirm(true)}>
              종료 및 채점
            </button>
          </section>
        </aside>
      </div>
      {confirm && (
        <div className="overlay">
          <section className="modal" role="dialog" aria-modal="true">
            <h2>학습을 종료할까요?</h2>
            <p>
              전체 {session.items.length}문항 중 미응답{' '}
              {session.items.filter((i) => i.answer === null).length}문항입니다.
            </p>
            <div className="inline">
              <button
                autoFocus
                className="secondary"
                onClick={() => setConfirm(false)}
              >
                계속 풀기
              </button>
              <button className="primary" onClick={finish}>
                종료 및 채점
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
