import { day, dueDate, rate, type Meta, type State, type Item } from './domain'
export type Filters = ReturnType<typeof defaults>
export const defaults = () => ({
  subjects: [] as string[],
  region: '',
  grade: '',
  exam: '',
  from: '',
  to: '',
  unit: '',
  topic: '',
  keyword: '',
  kind: '',
  image: '',
  records: [] as string[],
  accuracy: '',
  unique: true,
  warnings: true,
  sort: '무작위',
  count: '20',
})
export const recordOptions = [
  '미풀이',
  '틀린 적 있음',
  '최근 오답',
  '즐겨찾기',
  '헷갈림',
  '복습 예정',
]
export function filterBank(
  all: Meta[],
  f: Filters,
  s: State,
  by: Record<string, Item[]>,
) {
  const seen = new Set<string>()
  const result = all.filter((q) => {
    const h = by[q.id] ?? [],
      n = s.notes[q.id],
      last = h.at(-1)
    const flags = [
      !h.some((i) => i.answer !== null),
      h.some((i) => !i.correct),
      last && !last.correct,
      n?.star,
      n?.confused,
      !n?.skipReview &&
        (n?.manual || (h.length && dueDate(h, s.settings.days) <= day())),
    ]
    return (
      (!f.subjects.length || f.subjects.includes(q.subject)) &&
      (['region', 'grade', 'exam', 'unit', 'topic', 'kind'] as const).every(
        (k) => !f[k] || q[k] === f[k],
      ) &&
      (!f.from || q.year >= +f.from) &&
      (!f.to || q.year <= +f.to) &&
      (!f.image || q.image === (f.image === '포함')) &&
      (f.warnings || !q.warning) &&
      (!f.accuracy || (h.length && rate(h) <= +f.accuracy)) &&
      f.records.every((k) => flags[recordOptions.indexOf(k)]) &&
      (!f.keyword ||
        f.keyword
          .toLowerCase()
          .split(/\s+/)
          .every((k) =>
            [q.title, q.topic, q.unit, ...q.keywords]
              .join(' ')
              .toLowerCase()
              .includes(k),
          ))
    )
  })
  const score = (q: Meta) => {
    const h = by[q.id] ?? []
    return f.sort === '최신 연도순'
      ? -q.year
      : f.sort === '오래된 연도순'
        ? q.year
        : f.sort === '정답률 낮은 순'
          ? h.length
            ? rate(h)
            : 101
          : f.sort === '최근에 풀지 않은 순'
            ? Date.parse(h.at(-1)?.at ?? '1970-01-01')
            : f.sort === '평균 풀이 시간이 긴 순'
              ? -h.reduce((a, i) => a + i.ms, 0) / Math.max(1, h.length)
              : 0
  }
  return result
    .sort((a, b) => score(a) - score(b))
    .filter((q) => {
      if (!f.unique) return true
      if (seen.has(q.group)) return false
      seen.add(q.group)
      return true
    })
}
