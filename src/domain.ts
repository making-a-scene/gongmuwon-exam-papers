import { z } from 'zod'
export interface Meta {
  id: string
  subject: string
  year: number
  exam: string
  region: string
  grade: string
  unit: string
  topic: string
  keywords: string[]
  kind: string
  group: string
  image: boolean
  warning: string
  title: string
  chunk: string
}
export interface Block {
  html: string
  images: string[]
}
export interface Question {
  id: string
  body: Block[]
  choices: (Block & { id: number })[]
  answers: number[]
  safe: boolean
  book: string
  number: number
  source: string
  figure: string
}
const itemSchema = z.object({
  id: z.string(),
  order: z.array(z.number()),
  answer: z.number().nullable(),
  eliminated: z.array(z.number()),
  confidence: z.string(),
  ms: z.number().nonnegative(),
  daily: z.record(z.string(), z.number().nonnegative()).optional(),
  graded: z.boolean(),
  correct: z.boolean(),
  at: z.union([z.literal(''), z.iso.datetime()]),
})
const sessionSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    mode: z.enum(['study', 'exam']),
    items: z.array(itemSchema).min(1),
    index: z.number().int().nonnegative(),
    started: z.iso.datetime(),
    finished: z.union([z.literal(''), z.iso.datetime()]),
    limit: z.number().nonnegative(),
    paused: z.boolean(),
  })
  .refine(
    (s) =>
      s.index < s.items.length &&
      new Set(s.items.map((i) => i.id)).size === s.items.length &&
      s.items.every((i) => !i.graded || !!i.at),
  )
const stroke = z.object({
  points: z.array(z.tuple([z.number(), z.number()])),
  tool: z.enum(['pen', 'highlighter']),
  anchor: z.string(),
  width: z.number().positive().optional(),
  font: z.number().positive().optional(),
})
const noteSchema = z.object({
  star: z.boolean(),
  confused: z.boolean(),
  error: z.boolean(),
  note: z.string(),
  manual: z.boolean(),
  reasons: z.array(z.string()),
  ink: z.array(stroke),
  skipReview: z.boolean().optional(),
})
export const dbSchema = z.object({
  version: z.literal(1),
  sessions: z.array(sessionSchema),
  notes: z.record(z.string(), noteSchema),
  settings: z.object({
    dark: z.boolean(),
    font: z.number().min(14).max(32),
    source: z.boolean(),
    shuffle: z.boolean(),
    days: z.array(z.number().int().min(1).max(365)).length(6),
  }),
  presets: z.record(
    z.string(),
    z
      .object({
        subjects: z.array(z.string()),
        records: z.array(z.string()),
        unique: z.boolean(),
        warnings: z.boolean(),
        region: z.string(),
        grade: z.string(),
        exam: z.string(),
        from: z.string(),
        to: z.string(),
        unit: z.string(),
        topic: z.string(),
        keyword: z.string(),
        kind: z.string(),
        image: z.string(),
        accuracy: z.string(),
        sort: z.string(),
        count: z.string(),
      })
      .partial(),
  ),
})
export type State = z.infer<typeof dbSchema>
export type Session = z.infer<typeof sessionSchema>
export type Item = z.infer<typeof itemSchema>
export type Note = z.infer<typeof noteSchema>
export type Stroke = z.infer<typeof stroke>
export const blankNote = (): Note => ({
  star: false,
  confused: false,
  error: false,
  note: '',
  manual: false,
  reasons: [],
  ink: [],
})
export const empty = (): State => ({
  version: 1,
  sessions: [],
  notes: {},
  settings: {
    dark: false,
    font: 19,
    source: true,
    shuffle: false,
    days: [1, 1, 3, 7, 14, 30],
  },
  presets: {},
})
const dayMs = 86400000
export const day = (date: Date | string | number = Date.now()) =>
  new Date(new Date(date).getTime() + 9 * 3600000).toISOString().slice(0, 10)
export const shiftDay = (date: string, n: number) =>
  new Date(Date.parse(date + 'T00:00:00Z') + n * dayMs)
    .toISOString()
    .slice(0, 10)
export const rate = (items: Item[]) =>
  items.length
    ? Math.round((items.filter((i) => i.correct).length / items.length) * 100)
    : 0
export const duration = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return s >= 60 ? Math.floor(s / 60) + '분 ' + (s % 60) + '초' : s + '초'
}
export function shuffled<T>(values: T[]) {
  const arr = [...values]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}
export function startSession(
  title: string,
  questions: Question[],
  mode: Session['mode'],
  shuffle: boolean,
  limit: number,
): Session {
  return {
    id: crypto.randomUUID(),
    title,
    mode,
    index: 0,
    started: new Date().toISOString(),
    finished: '',
    paused: false,
    limit,
    items: questions.map((q) => {
      const ids = q.choices.map((c) => c.id)
      return {
        id: q.id,
        order: shuffle && q.safe ? shuffled(ids) : ids,
        answer: null,
        eliminated: [],
        confidence: '',
        ms: 0,
        graded: false,
        correct: false,
        at: '',
      }
    }),
  }
}
export function grade(
  i: Item,
  q: Question,
  at = new Date().toISOString(),
): Item {
  return i.graded
    ? i
    : {
        ...i,
        graded: true,
        correct: i.answer !== null && q.answers.includes(i.answer),
        at,
      }
}
export function history(s: State) {
  return s.sessions
    .flatMap((x) => x.items.filter((i) => i.graded))
    .sort((a, b) => a.at.localeCompare(b.at))
}
export function grouped<T>(rows: T[], key: (r: T) => string) {
  return rows.reduce<Record<string, T[]>>((out, row) => {
    ;(out[key(row)] ??= []).push(row)
    return out
  }, {})
}
export function dueDate(items: Item[], days: number[]) {
  const last = items.at(-1)
  if (!last) return ''
  let streak = 0
  for (
    let i = items.length - 1;
    i >= 0 && items[i].correct && items[i].confidence === '확실함';
    i--
  )
    streak++
  const slot = !last.correct
    ? 0
    : last.confidence === '찍음'
      ? 1
      : last.confidence !== '확실함'
        ? 2
        : streak >= 3
          ? 5
          : streak === 2
            ? 4
            : 3
  return shiftDay(day(last.at), days[slot])
}
export function related(q: Meta, all: Meta[], seen: Record<string, Item[]>) {
  return all
    .filter((x) => x.group !== q.group)
    .map((x) => ({
      x,
      score:
        (x.topic === q.topic ? 6 : 0) +
        x.keywords.filter((k) => q.keywords.includes(k)).length * 3 +
        (x.unit === q.unit ? 1 : 0),
    }))
    .filter((x) => x.score > 0)
    .sort(
      (a, b) =>
        b.score +
        (seen[b.x.id] ? 0 : 1) +
        (b.x.exam !== q.exam ? 0.5 : 0) -
        (a.score + (seen[a.x.id] ? 0 : 1) + (a.x.exam !== q.exam ? 0.5 : 0)),
    )
    .slice(0, 8)
    .map((v) => v.x)
}
export const reasons = [
  '개념 부족',
  '단순 실수',
  '문제 잘못 읽음',
  '계산 실수',
  '선지 혼동',
  '시간 부족',
  '기타',
]
export function priorities(all: Meta[], items: Item[]) {
  const byId = grouped(items, (i) => i.id),
    year = Math.max(...all.map((x) => x.year))
  return Object.entries(grouped(all, (q) => q.unit))
    .map(([unit, qs]) => {
      const attempts = qs.flatMap((q) => byId[q.id] ?? [])
      const n = attempts.length
      const latest = attempts
        .map((i) => i.at)
        .sort()
        .at(-1)
      const age = latest
        ? Math.min(30, (Date.now() - Date.parse(latest)) / dayMs) / 30
        : 0
      const weight = (attempts.filter((i) => !i.correct).length + 1) / (n + 4)
      return {
        unit,
        n,
        accuracy: rate(attempts),
        avg: n ? attempts.reduce((s, i) => s + i.ms, 0) / n : 0,
        score:
          weight * 0.5 +
          Math.min(1, qs.filter((q) => q.year >= year - 4).length / 40) * 0.2 +
          Math.min(
            1,
            attempts.reduce((s, i) => s + i.ms, 0) / (Math.max(1, n) * 120000),
          ) *
            0.15 +
          age * 0.15,
      }
    })
    .filter((x) => x.n)
    .sort((a, b) => b.score - a.score)
}

export function addTime(item: Item, elapsed: number, end = Date.now()): Item {
  const daily = { ...item.daily }
  let cursor = end - elapsed
  while (cursor < end) {
    const d = day(cursor)
    const midnight = Date.parse(shiftDay(d, 1) + 'T00:00:00+09:00')
    const next = Math.min(end, midnight)
    daily[d] = (daily[d] ?? 0) + next - cursor
    cursor = next
  }
  return { ...item, ms: item.ms + elapsed, daily }
}

export function studyTimeByDay(state: State) {
  const totals: Record<string, number> = {}
  for (const session of state.sessions) {
    for (const item of session.items) {
      const buckets = item.daily ?? (item.at ? { [day(item.at)]: item.ms } : {})
      for (const [date, ms] of Object.entries(buckets))
        totals[date] = (totals[date] ?? 0) + ms
    }
  }
  return totals
}
