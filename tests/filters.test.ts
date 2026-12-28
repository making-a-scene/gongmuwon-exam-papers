import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { defaults, filterBank } from '../src/filters'
import { empty, blankNote, type Meta } from '../src/domain'
it('조건을 모두 적용한 뒤 같은 내용의 책형을 한 번만 센다', () => {
  const all: Meta[] = JSON.parse(readFileSync('public/bank/index.json', 'utf8'))
  const f = defaults(),
    s = empty()
  expect(filterBank(all, f, s, {})).toHaveLength(1701)
  expect(filterBank(all, { ...f, unique: false }, s, {})).toHaveLength(1833)
  const q = all.find((x) => x.grade === '9급' && !x.warning)!
  s.notes[q.id] = { ...blankNote(), star: true }
  const result = filterBank(
    all,
    {
      ...f,
      subjects: [q.subject],
      warnings: false,
      region: q.region,
      grade: q.grade,
      from: String(q.year),
      to: String(q.year),
      records: ['즐겨찾기', '미풀이'],
    },
    s,
    {},
  )
  expect(result).toEqual([q])
})
