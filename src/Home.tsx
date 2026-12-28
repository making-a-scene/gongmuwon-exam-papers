import { useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Clock3,
  Database,
  FileCheck2,
  Flame,
  Layers3,
  ListChecks,
  Monitor,
  Network,
  NotebookPen,
  Play,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Target,
  Timer,
  TrendingUp,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useLab } from './context'
import {
  day,
  grouped,
  history,
  priorities,
  rate,
  shiftDay,
  studyTimeByDay,
  shuffled,
  dueDate,
  type Item,
} from './domain'
import { Books } from './components/Books'
export const subjectIcon = (s: string) =>
  s.includes('컴퓨터')
    ? Monitor
    : s.includes('네트워크')
      ? Network
      : s.includes('보호')
        ? ShieldCheck
        : Database
export const subjectColor = (s: string) =>
  s.includes('컴퓨터') ? 'violet' : s.includes('네트워크') ? 'orange' : 'teal'
export function Weekly({ rows }: { rows: Item[] }) {
  const per = grouped(rows, (i) => day(i.at))
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(day(), i - 6))
  const max = Math.max(4, ...days.map((d) => per[d]?.length ?? 0))
  return (
    <div className="week">
      <div className="week-labels">
        {[max, Math.round(max / 2), 0].map((n, i) => (
          <small key={i}>{n}</small>
        ))}
      </div>
      <div className="plot">
        {days.map((d, i) => (
          <div className="column" key={d}>
            <div
              className="bar-wrap"
              title={d + ' · ' + (per[d]?.length ?? 0) + '문항'}
            >
              <div
                style={{ height: ((per[d]?.length ?? 0) / max) * 100 + '%' }}
              />
            </div>
            <small className={i === 6 ? 'now' : ''}>
              {i === 6
                ? '오늘'
                : '일월화수목금토'[new Date(d + 'T12:00:00Z').getUTCDay()]}
            </small>
          </div>
        ))}
      </div>
    </div>
  )
}
export default function Home() {
  const [expanded, setExpanded] = useState(false)
  const { s, all, start } = useLab(),
    nav = useNavigate()
  const attempts = history(s),
    allBy = grouped(attempts, (i) => i.id),
    h = attempts.filter((i) => i.answer !== null),
    today = h.filter((i) => day(i.at) === day()),
    by = grouped(h, (i) => i.id),
    subjects = grouped(all, (q) => q.subject)
  const fresh = all.filter((q) => !by[q.id] && !q.warning)
  const dedup = (qs: typeof all) =>
    [...new Map(shuffled(qs).map((q) => [q.group, q])).values()].slice(0, 20)
  const active = s.sessions.find((x) => !x.finished),
    due = all.filter(
      (q) =>
        !s.notes[q.id]?.skipReview &&
        (s.notes[q.id]?.manual ||
          (allBy[q.id] && dueDate(allBy[q.id], s.settings.days) <= day())),
    )
  const startNew = () => start(dedup(fresh), '새로운 문제 20개')
  const weak = priorities(all, h)
  const dailyTime = studyTimeByDay(s),
    todayMs = dailyTime[day()] ?? 0
  const dates = new Set([...h.map((i) => day(i.at)), ...Object.keys(dailyTime)])
  let streak = 0
  for (
    let d = dates.has(day()) ? day() : shiftDay(day(), -1);
    dates.has(d);
    d = shiftDay(d, -1)
  )
    streak++
  const cards = [
    {
      label: '오늘 푼 문제',
      val: today.length,
      unit: '문항',
      icon: FileCheck2,
      color: 'violet',
      sub: '누적 ' + h.length + '문항',
    },
    {
      label: '오늘의 정답률',
      val: rate(today),
      unit: '%',
      icon: Target,
      color: 'teal',
      sub: '정답 ' + today.filter((i) => i.correct).length + '문항',
    },
    {
      label: '오늘의 풀이 시간',
      val: Math.floor(
        todayMs / (todayMs > 0 && todayMs < 60000 ? 1000 : 60000),
      ),
      unit: todayMs > 0 && todayMs < 60000 ? '초' : '분',
      icon: Clock3,
      color: 'orange',
      sub: '실제 풀이 시간 기준',
    },
    {
      label: '연속 학습',
      val: streak,
      unit: '일',
      icon: Flame,
      color: 'pink',
      sub: '학습일 기준',
    },
  ]
  const quick = [
    {
      name: '오늘의 복습',
      desc: '복습 예정 ' + due.length + '문항',
      icon: RotateCcw,
      color: 'teal',
      fn: () => start(due, '오늘의 복습'),
    },
    {
      name: '새로운 문제',
      desc: '미풀이 20문항',
      icon: Layers3,
      color: 'blue',
      fn: startNew,
    },
    {
      name: '오답 다시 풀기',
      desc: '틀린 문제 집중 학습',
      icon: NotebookPen,
      color: 'orange',
      fn: () =>
        start(
          dedup(all.filter((q) => allBy[q.id]?.some((i) => !i.correct))),
          '오답 다시 풀기',
        ),
    },
    {
      name: '맞춤 문제 풀이',
      desc: '조건별 문제 구성',
      icon: Settings2,
      color: 'violet',
      fn: () => nav('/bank'),
    },
    {
      name: '모의고사',
      desc: '실전처럼 시간 측정',
      icon: Timer,
      color: 'pink',
      fn: () => nav('/exam'),
    },
  ]
  return (
    <>
      <div className="page-title">
        <div>
          <h1>학습 대시보드</h1>
          <p>오늘의 학습 현황을 확인하고, 나에게 맞는 문제를 풀어보세요.</p>
        </div>
        <span className="date-chip">
          <CalendarDays size={15} />
          {new Intl.DateTimeFormat('ko-KR', {
            month: 'long',
            day: 'numeric',
            weekday: 'short',
            timeZone: 'Asia/Seoul',
          }).format(new Date())}
        </span>
      </div>
      <section className="hero">
        <div className="hero-content">
          <div className="hero-eyebrow">
            <span />
            오늘의 학습
          </div>
          <h2>{active ? '이어서 학습할까요?' : '새로운 문제로 시작하세요'}</h2>
          <p>
            {active
              ? active.title + ' · ' + (active.index + 1) + '번째 문항'
              : '아직 풀지 않은 기출문제 20개로 오늘의 학습을 시작해요.'}
          </p>
          <button
            onClick={() => (active ? nav('/solve/' + active.id) : startNew())}
          >
            <Play size={15} fill="currentColor" />
            {active ? '이어서 풀기' : '학습 시작하기'}
            <ArrowRight size={16} />
          </button>
        </div>
        <Books />
      </section>
      <div className="metrics">
        {cards.map(({ label, val, unit, icon: I, color, sub }) => (
          <div className="metric" key={label}>
            <div className="metric-label">
              <span className={'tint ' + color}>
                <I size={17} />
              </span>
              {label}
            </div>
            <b>
              {val}
              <small>{unit}</small>
            </b>
            <span>{sub}</span>
          </div>
        ))}
      </div>
      <section>
        <div className="section-title">
          <h2>빠른 시작</h2>
        </div>
        <div className="quick">
          {quick.map(({ name, desc, icon: I, color, fn }) => (
            <button key={name} onClick={fn}>
              <span className={'iconbox ' + color}>
                <I size={22} />
              </span>
              <b>{name}</b>
              <small>{desc}</small>
              <ChevronRight className="quick-arrow" size={15} />
            </button>
          ))}
        </div>
      </section>
      <div className="two-panels">
        <section className="panel">
          <div className="section-title">
            <h2>
              <TrendingUp />
              최근 7일 학습량
            </h2>
            <Link to="/stats">
              통계 보기 <ChevronRight />
            </Link>
          </div>
          <div className="chart-caption">
            <strong>
              {h.filter((i) => day(i.at) >= shiftDay(day(), -6)).length}
              <small> 문항</small>
            </strong>
            <span>
              <i />
              풀이 문항 수
            </span>
          </div>
          <Weekly rows={h} />
        </section>
        <section className="panel">
          <div className="section-title">
            <h2>
              <BookOpen />
              과목별 학습 진도
            </h2>
            <Link to="/bank">
              문제은행 <ChevronRight />
            </Link>
          </div>
          {Object.entries(subjects)
            .sort(([a], [b]) => b.localeCompare(a, 'ko'))
            .map(([name, qs]) => {
              const I = subjectIcon(name),
                done = qs.filter((q) => by[q.id]).length
              return (
                <button
                  className="subject-row"
                  key={name}
                  onClick={() =>
                    nav('/bank?subject=' + encodeURIComponent(name))
                  }
                >
                  <span className={'iconbox ' + subjectColor(name)}>
                    <I size={20} />
                  </span>
                  <div>
                    <div className="between">
                      <b>{name}</b>
                      <small>
                        {done} / {qs.length}문항
                      </small>
                    </div>
                    <div className="track">
                      <i style={{ width: (100 * done) / qs.length + '%' }} />
                    </div>
                  </div>
                </button>
              )
            })}
          <div className="progress-foot">
            <Layers3 size={14} />
            전체 학습 진도{' '}
            <b>
              {Object.keys(by).length.toLocaleString()} /{' '}
              {all.length.toLocaleString()}문항
            </b>
          </div>
        </section>
      </div>
      <div className="two-panels">
        <section className="panel">
          <h2>
            <ListChecks />
            최근 학습 기록
          </h2>
          {s.sessions.length > 4 && (
            <button className="link" onClick={() => setExpanded(!expanded)}>
              {expanded ? '최근 4회 보기' : '전체 회차 보기'}
            </button>
          )}
          {s.sessions.slice(0, expanded ? undefined : 4).map((x) => (
            <Link
              className="list-row"
              key={x.id}
              to={(x.finished ? '/result/' : '/solve/') + x.id}
            >
              {x.title}
              <span>
                {x.finished ? '완료' : '진행 중'} <ChevronRight size={14} />
              </span>
            </Link>
          ))}
          {!s.sessions.length && (
            <p className="muted">첫 학습을 시작하면 여기에 기록이 쌓여요.</p>
          )}
        </section>
        <section className="panel">
          <h2>
            <Target />
            최근 취약 단원
          </h2>
          {weak.slice(0, 3).map((x) => (
            <Link
              key={x.unit}
              className="list-row"
              to={'/bank?unit=' + encodeURIComponent(x.unit)}
            >
              {x.unit}
              <span>정답률 {x.accuracy}%</span>
            </Link>
          ))}
          {!weak.length && (
            <p className="muted">
              문제를 풀면 집중해서 복습할 단원을 확인할 수 있어요.
            </p>
          )}
        </section>
      </div>
    </>
  )
}
