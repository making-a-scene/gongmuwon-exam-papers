import { useState } from 'react'
import { Link, useParams, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, NotebookPen, Target, TrendingUp } from 'lucide-react'
import { useLab } from './context'
import {
  blankNote,
  day,
  dueDate,
  duration,
  grouped,
  history,
  priorities,
  rate,
  reasons,
  related,
  shiftDay,
  studyTimeByDay,
  type Item,
  type Meta,
} from './domain'
import { question } from './data'
import { Toggle } from './components/Toggle'
import { warning } from './Solve'
export function QRow({ q, tail }: { q: Meta; tail?: string }) {
  return (
    <Link className="list-row" to={'/question/' + q.id}>
      <div>
        <small>
          {q.subject} · {q.year} · {q.topic}
        </small>
        <p>{q.title}</p>
      </div>
      <span>
        {tail}
        <ChevronRight size={15} />
      </span>
    </Link>
  )
}
function Breakdown({
  title,
  rows,
  group,
}: {
  title: string
  rows: Item[]
  group: (i: Item) => string
}) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      {Object.entries(grouped(rows, group)).map(([name, items]) => (
        <div className="breakdown" key={name}>
          <div className="between">
            <b>{name || '미입력'}</b>
            <small>
              {items.length}회 · {rate(items)}%
            </small>
          </div>
          <div className="track">
            <i style={{ width: rate(items) + '%' }} />
          </div>
        </div>
      ))}
      {!rows.length && <p className="muted">풀이 기록이 쌓이면 표시됩니다.</p>}
    </section>
  )
}
export function Tiles({ values }: { values: [string, string | number][] }) {
  return (
    <div className="report-tiles">
      {values.map(([a, b]) => (
        <div key={a}>
          <small>{a}</small>
          <strong>{b}</strong>
        </div>
      ))}
    </div>
  )
}
export function Result() {
  const { s, all, start } = useLab(),
    id = useParams().id,
    ss = s.sessions.find((x) => x.id === id)
  if (!ss) return <p>회차를 찾을 수 없습니다.</p>
  if (!ss.finished) return <Link to={'/solve/' + id}>이어서 풀기</Link>
  const items = ss.items,
    meta = (i: Item) => all.find((q) => q.id === i.id)!,
    spent = items.reduce((t, i) => t + i.ms, 0),
    prev = s.sessions
      .filter(
        (x) =>
          x.finished &&
          x.finished < ss.finished &&
          x.mode === ss.mode &&
          x.items.length === items.length &&
          x.items.every((i) => items.some((j) => j.id === i.id)),
      )
      .sort((a, b) => b.finished.localeCompare(a.finished))[0]
  const wrong = items.filter((i) => !i.correct),
    unsure = items.filter(
      (i) => i.confidence === '헷갈림' || s.notes[i.id]?.confused,
    )
  return (
    <>
      <div className="page-title">
        <div>
          <small className="kicker">
            {day(ss.finished)} · {ss.title}
          </small>
          <h1>채점 결과</h1>
        </div>
      </div>
      <section className="panel">
        <h2>
          <Target />
          학습 성적
        </h2>
        <Tiles
          values={[
            ['총점 (100점 만점)', rate(items) + '점'],
            ['정답률', rate(items) + '%'],
            ['정답', items.length - wrong.length],
            ['오답', wrong.filter((i) => i.answer !== null).length],
            ['미응답', items.filter((i) => i.answer === null).length],
            ['풀이 시간', duration(spent)],
            ['평균 시간', duration(spent / items.length)],
            [
              '동일 구성 이전 회차',
              prev ? rate(items) - rate(prev.items) + '%p' : '첫 회차',
            ],
          ]}
        />
        <div className="inline">
          <button
            className="primary"
            onClick={() => start(items.map(meta), ss.title, ss.mode, ss.limit)}
          >
            동일 구성 재시험
          </button>
          <button
            className="secondary"
            disabled={!wrong.length}
            onClick={() => start(wrong.map(meta), '틀린 문제 복습')}
          >
            오답 다시 풀기
          </button>
          <button
            className="secondary"
            disabled={!unsure.length}
            onClick={() => start(unsure.map(meta), '헷갈린 문제 복습')}
          >
            헷갈린 문제 풀기
          </button>
        </div>
      </section>
      <div className="two-panels">
        <Breakdown
          title="과목별 정답률"
          rows={items}
          group={(i) => meta(i).subject}
        />
        <Breakdown
          title="확신도별 정답률"
          rows={items}
          group={(i) => i.confidence}
        />
      </div>
      <Breakdown
        title="단원별 정답률"
        rows={items}
        group={(i) => meta(i).unit}
      />
      <section className="panel">
        <h2>문항별 결과</h2>
        {items.map((i, k) => (
          <QRow
            key={i.id}
            q={meta(i)}
            tail={[
              k + 1 + '번',
              i.answer === null ? '미응답' : i.correct ? '정답' : '오답',
              i.confidence === '확실함' && !i.correct ? '확신 오답' : '',
              i.confidence === '찍음' && i.correct ? '찍어서 정답' : '',
              i.ms === Math.max(...items.map((j) => j.ms)) ? '최장 시간' : '',
              duration(i.ms),
              warning(meta(i).warning),
            ]
              .filter(Boolean)
              .join(' · ')}
          />
        ))}
      </section>
    </>
  )
}
export function Notebook() {
  const { s, all, start } = useLab(),
    path = useLocation().pathname,
    by = grouped(history(s), (i) => i.id)
  const [filter, set] = useState(
    path === '/favorites'
      ? '즐겨찾기'
      : path === '/review'
        ? '복습 예정'
        : '오답',
  )
  const qs = all.filter((q) => {
    const n = s.notes[q.id],
      rows = by[q.id] ?? []
    return filter === '오답'
      ? rows.some((i) => !i.correct)
      : filter === '즐겨찾기'
        ? n?.star
        : filter === '헷갈림'
          ? n?.confused
          : filter === '메모'
            ? !!n?.note
            : filter === '오류 표시'
              ? n?.error
              : !n?.skipReview &&
                (n?.manual ||
                  (rows.length && dueDate(rows, s.settings.days) <= day()))
  })
  return (
    <>
      <div className="page-title">
        <div>
          <h1>
            {path === '/favorites'
              ? '즐겨찾기'
              : path === '/review'
                ? '오늘의 복습'
                : '오답노트'}
          </h1>
          <p>다시 살펴볼 문항과 개인 기록을 한곳에서 관리하세요.</p>
        </div>
      </div>
      <section className="panel">
        <div className="inline">
          {['오답', '복습 예정', '즐겨찾기', '헷갈림', '메모', '오류 표시'].map(
            (v) => (
              <Toggle key={v} active={v === filter} onClick={() => set(v)}>
                {v}
              </Toggle>
            ),
          )}
        </div>
        <div className="section-title">
          <h2>
            {filter} {qs.length}문항
          </h2>
          <button
            className="primary"
            disabled={!qs.length}
            onClick={() => start(qs, filter + ' 복습')}
          >
            모아서 풀기
          </button>
        </div>
        {qs.map((q) => (
          <QRow q={q} key={q.id} tail={(by[q.id]?.length ?? 0) + '회 풀이'} />
        ))}
        {!qs.length && (
          <div className="empty">
            <NotebookPen />
            <h2>아직 등록된 문항이 없어요</h2>
            <p>문제를 풀거나 표시하면 이곳에서 다시 볼 수 있어요.</p>
            <Link className="secondary" to="/bank">
              문제은행 열기
            </Link>
          </div>
        )}
      </section>
    </>
  )
}
export function Detail() {
  const { all, s, note, start } = useLab(),
    id = useParams().id!,
    m = all.find((q) => q.id === id),
    { data: q, error } = useQuery({
      queryKey: ['q', id],
      queryFn: () => question(m!),
      enabled: !!m,
    })
  if (!m || error) return <p>문항을 찾을 수 없습니다.</p>
  if (!q) return <p>문항 불러오는 중…</p>
  const by = grouped(history(s), (i) => i.id),
    rows = by[id] ?? [],
    n = s.notes[id] ?? blankNote()
  return (
    <>
      <div className="page-title">
        <div>
          <small className="kicker">
            {m.subject} · {m.year} · {m.exam}
          </small>
          <h1>문항 상세</h1>
        </div>
        <button className="primary" onClick={() => start([m], '한 문제 학습')}>
          다시 풀기
        </button>
      </div>
      <section className="panel">
        <p className="muted">
          {m.unit} › {m.topic} · 자동 분류
        </p>
        {[...q.body, ...q.choices].map((b, i) => (
          <div className="detail-block" key={i}>
            {i >= q.body.length && <b>{q.choices[i - q.body.length].id}번</b>}
            <div
              className="rich"
              dangerouslySetInnerHTML={{ __html: b.html }}
            />
            {b.images.map((v, j) => (
              <img key={j} src={v} alt="문항 자료" />
            ))}
          </div>
        ))}
        <div className="feedback">
          <b>인정 정답 {q.answers.join(', ')}번</b>
          <p>
            {q.source} · {q.book}형 {q.number}번 {warning(m.warning)}
          </p>
          {q.figure && <p>{q.figure}</p>}
        </div>
      </section>
      <section className="panel">
        <h2>나의 학습 기록</h2>
        <Tiles
          values={[
            ['누적 풀이', rows.length],
            ['누적 정답', rows.filter((i) => i.correct).length],
            ['누적 오답', rows.filter((i) => !i.correct).length],
            ['정답률', rate(rows) + '%'],
            [
              '평균 풀이 시간',
              duration(
                rows.reduce((a, i) => a + i.ms, 0) / Math.max(1, rows.length),
              ),
            ],
            [
              '다음 복습',
              n.skipReview
                ? '해제됨'
                : n.manual
                  ? day()
                  : dueDate(rows, s.settings.days) || '—',
            ],
          ]}
        />
        <div className="inline">
          <Toggle active={n.star} onClick={() => note(id, { star: !n.star })}>
            즐겨찾기
          </Toggle>
          <Toggle
            active={n.confused}
            onClick={() => note(id, { confused: !n.confused })}
          >
            헷갈림
          </Toggle>
          <Toggle
            active={!n.skipReview && (n.manual || !!rows.length)}
            onClick={() => {
              const enabled = !n.skipReview && (n.manual || !!rows.length)
              note(id, { manual: !enabled, skipReview: enabled })
            }}
          >
            복습 등록
          </Toggle>
        </div>
        <label>
          개인 메모
          <textarea
            value={n.note}
            onChange={(e) => note(id, { note: e.target.value })}
          />
        </label>
        <fieldset>
          <legend>오답 원인</legend>
          {reasons.map((r) => (
            <Toggle
              key={r}
              active={n.reasons.includes(r)}
              onClick={() =>
                note(id, {
                  reasons: n.reasons.includes(r)
                    ? n.reasons.filter((v) => v !== r)
                    : [...n.reasons, r],
                })
              }
            >
              {r}
            </Toggle>
          ))}
        </fieldset>
        {rows
          .slice()
          .reverse()
          .map((i, k) => (
            <div className="list-row" key={k}>
              <div>
                <b>
                  {day(i.at)} ·{' '}
                  {i.correct ? '정답' : i.answer === null ? '미응답' : '오답'}
                </b>
                <p>
                  선택{' '}
                  {i.answer === null
                    ? '없음'
                    : i.order.indexOf(i.answer) +
                      1 +
                      '번 (원본 ' +
                      i.answer +
                      '번)'}{' '}
                  · {i.confidence || '확신도 미입력'} · {duration(i.ms)}
                </p>
              </div>
            </div>
          ))}
      </section>
      <section className="panel">
        <h2>함께 풀면 좋은 관련 기출</h2>
        {related(m, all, by).map((x) => (
          <QRow q={x} key={x.id} />
        ))}
      </section>
    </>
  )
}
export function Stats() {
  const { all, s } = useLab(),
    [period, setPeriod] = useState('일별'),
    h = history(s).filter((i) => i.answer !== null),
    by = grouped(h, (i) => i.id),
    map = new Map(all.map((q) => [q.id, q])),
    unique = Object.values(by),
    weak = priorities(all, h)
  const periodKey = (d: string) =>
    period === '월별'
      ? d.slice(0, 7)
      : period === '주별'
        ? shiftDay(d, -((new Date(d).getUTCDay() + 6) % 7))
        : d
  const rowsByPeriod = grouped(h, (i) => periodKey(day(i.at)))
  const times: Record<string, number> = {}
  for (const [d, ms] of Object.entries(studyTimeByDay(s))) {
    const key = periodKey(d)
    times[key] = (times[key] ?? 0) + ms
  }
  const periods = [
    ...new Set([...Object.keys(rowsByPeriod), ...Object.keys(times)]),
  ]
    .sort()
    .slice(-12)
  return (
    <>
      <div className="page-title">
        <div>
          <h1>학습 통계</h1>
          <p>풀이 이력으로 학습량과 정확도의 변화를 살펴보세요.</p>
        </div>
      </div>
      <section className="panel">
        <Tiles
          values={[
            ['누적 풀이', h.length + '회'],
            ['누적 정답률', rate(h) + '%'],
            ['최초 풀이 정답률', rate(unique.map((x) => x[0])) + '%'],
            ['최근 풀이 정답률', rate(unique.map((x) => x.at(-1)!)) + '%'],
            [
              '학습 완료 비율',
              ((unique.length / all.length) * 100).toFixed(1) + '%',
            ],
          ]}
        />
      </section>
      <section className="panel">
        <div className="section-title">
          <h2>
            <TrendingUp />
            학습 추이
          </h2>
          <div>
            {['일별', '주별', '월별'].map((v) => (
              <Toggle
                key={v}
                active={v === period}
                onClick={() => setPeriod(v)}
              >
                {v}
              </Toggle>
            ))}
          </div>
        </div>
        <table>
          <thead>
            <tr>
              {['기간', '학습량', '풀이 시간', '정답률'].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {periods.map((d) => (
              <tr key={d}>
                <td>{d}</td>
                <td>{rowsByPeriod[d]?.length ?? 0}문항</td>
                <td>{duration(times[d] ?? 0)}</td>
                <td>{rowsByPeriod[d] ? rate(rowsByPeriod[d]) + '%' : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!periods.length && <p className="muted">아직 풀이 기록이 없습니다.</p>}
      </section>
      <div className="two-panels">
        <Breakdown
          title="과목별 정답률"
          rows={h}
          group={(i) => map.get(i.id)?.subject ?? '기타'}
        />
        <section className="panel">
          <h2>오답 원인 분포</h2>
          {reasons.map((r) => (
            <div key={r} className="list-row">
              {r}
              <span>
                {
                  Object.values(s.notes).filter((n) => n.reasons.includes(r))
                    .length
                }
                문항
              </span>
            </div>
          ))}
        </section>
      </div>
      <section className="panel">
        <h2>단원별 복습 우선순위</h2>
        <p className="muted">
          오답률 50%, 최근 5개년 출제 빈도 20%, 평균 풀이 시간과 마지막 학습
          경과일 각 15%를 반영합니다. 소수 기록은 가상 표본 4회(오답 1회)를 더해
          보정합니다.
        </p>
        {weak.map((x) => (
          <Link
            className="list-row"
            key={x.unit}
            to={'/bank?unit=' + encodeURIComponent(x.unit)}
          >
            {x.unit}
            <span>
              {x.n}회 · {x.accuracy}% · 평균 {duration(x.avg)}
            </span>
          </Link>
        ))}
      </section>
      {['반복해서 틀린 문항', '처음 맞힌 후 다시 틀린 문항'].map((t, k) => {
        const qs = all.filter((q) => {
          const a = by[q.id] ?? []
          return k
            ? a[0]?.correct && a.slice(1).some((i) => !i.correct)
            : a.filter((i) => !i.correct).length >= 2
        })
        return (
          <section className="panel" key={t}>
            <h2>{t}</h2>
            {qs.map((q) => (
              <QRow key={q.id} q={q} />
            ))}
            {!qs.length && <p className="muted">해당 문항이 없습니다.</p>}
          </section>
        )
      })}
    </>
  )
}
