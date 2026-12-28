import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  day,
  shiftDay,
  dueDate,
  grade,
  startSession,
  dbSchema,
  empty,
  rate,
  history,
  priorities,
  type Meta,
  type Question,
} from '../src/domain'
const read = (name: string) =>
  JSON.parse(readFileSync('public/bank/' + name, 'utf8'))
const all: Meta[] = read('index.json'),
  qs: Question[] = [...new Set(all.map((q) => q.chunk))].flatMap(read)
describe('기출문제 엔진', () => {
  it('모든 원본 문항과 선택지 순서별로 정답을 유지한다', () => {
    expect(qs.length).toBe(1833)
    for (const q of qs) {
      const item = startSession('검증', [q], 'study', true, 0).items[0]
      if (!q.safe) expect(item.order).toEqual(q.choices.map((c) => c.id))
      for (const a of item.order)
        expect(grade({ ...item, answer: a }, q).correct).toBe(
          q.answers.includes(a),
        )
      expect(grade(item, q).correct).toBe(false)
    }
  })
  it('복수 인정 정답, 5지선다, 회차 보존과 중복 제출', () => {
    const q = { ...qs.find((q) => q.answers.length > 1)!, safe: true }
    q.choices = [...q.choices, { id: 5, html: '추가', images: [] }]
    const ss = startSession('시험', [q], 'exam', true, 10000)
    for (const a of q.answers)
      expect(grade({ ...ss.items[0], answer: a }, q).correct).toBe(true)
    const first = grade({ ...ss.items[0], answer: q.answers[0] }, q)
    expect(grade(first, q)).toBe(first)
    const s = empty()
    s.sessions = [
      { ...ss, items: [first] },
      { ...ss, id: crypto.randomUUID(), items: [grade(ss.items[0], q)] },
    ]
    expect(history(s)).toHaveLength(2)
    expect(rate(history(s))).toBe(50)
    expect(priorities(all, history(s))[0].n).toBe(2)
    expect(dbSchema.parse(JSON.parse(JSON.stringify(s)))).toEqual(s)
  })
  it('서울 날짜 경계와 확신도별 복습 간격 및 오답 초기화', () => {
    const at = '2025-12-31T15:00:00Z',
      base = day(at)
    expect(base).toBe('2026-01-01')
    const i = {
      ...startSession('시험', [qs[0]], 'study', false, 0).items[0],
      at,
      correct: true,
      confidence: '확실함',
    }
    const days = empty().settings.days
    for (const [n, interval] of [
      [1, 7],
      [2, 14],
      [3, 30],
      [5, 30],
    ])
      expect(dueDate(Array(n).fill(i), days)).toBe(shiftDay(base, interval))
    expect(dueDate([i, { ...i, correct: false }, i], days)).toBe(
      shiftDay(base, 7),
    )
    for (const [confidence, offset] of [
      ['찍음', 1],
      ['헷갈림', 3],
    ] as const)
      expect(dueDate([{ ...i, confidence }], days)).toBe(shiftDay(base, offset))
  })
})

import { addTime } from '../src/domain'
it('자정을 넘겨 공부한 실제 시간만 서울 학습일별로 배분한다', () => {
  const item = startSession('시간', [qs[0]], 'study', false, 0).items[0]
  const next = addTime(item, 2500, Date.parse('2026-12-10T15:00:01Z'))
  expect(next.ms).toBe(2500)
  expect(next.daily).toEqual({ '2026-12-10': 1500, '2026-12-11': 1000 })
})
