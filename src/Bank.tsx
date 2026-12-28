import { defaults, recordOptions, filterBank, type Filters } from './filters'
import { Toggle } from './components/Toggle'
import { useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import {
  BookOpen,
  ChevronRight,
  ListFilter,
  Play,
  Save,
  SlidersHorizontal,
} from 'lucide-react'
import { useLab } from './context'
import { day, grouped, history, shuffled, type Meta } from './domain'
export function Bank() {
  const { s, all, start, update, notify } = useLab(),
    [params] = useSearchParams(),
    exam = useLocation().pathname === '/exam'
  const [f, set] = useState<Filters>(() => ({
    ...defaults(),
    subjects: params.has('subject') ? [params.get('subject')!] : [],
    unit: params.get('unit') ?? '',
  }))
  const [extra, more] = useState(false),
    [name, setName] = useState(''),
    [mins, time] = useState('20'),
    [shuffle, mix] = useState(s.settings.shuffle),
    [page, setPage] = useState(1)
  const put = <K extends keyof Filters>(k: K, v: Filters[K]) => {
    set({ ...f, [k]: v })
    setPage(1)
  }
  const toggle = (k: 'subjects' | 'records', v: string) =>
    put(k, f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v])
  const by = grouped(history(s), (i) => i.id),
    rows = filterBank(all, f, s, by)
  const select = (
    key:
      | 'region'
      | 'grade'
      | 'exam'
      | 'unit'
      | 'topic'
      | 'kind'
      | 'image'
      | 'sort',
    label: string,
    values: string[],
  ) => (
    <label>
      {label}
      <select value={f[key]} onChange={(e) => put(key, e.target.value)}>
        {key !== 'sort' && <option value="">전체</option>}
        {values.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  )
  const vals = (k: keyof Meta) =>
    Array.from(new Set(all.map((q) => String(q[k])))).sort()
  const presets: Record<string, Partial<Filters>> = {
    '최근 10년 국가직 컴퓨터일반': {
      subjects: ['컴퓨터일반'],
      region: '국가직',
      from: String(Number(day().slice(0, 4)) - 9),
    },
    '지방직 정보보호론': { subjects: ['정보보호론'], region: '지방직' },
    '정보보호론 + 네트워크보안': { subjects: ['정보보호론', '네트워크보안'] },
    'C언어 및 포인터': { keyword: '포인터' },
    암호학: { keyword: '암호' },
    개인정보보호법: { keyword: '개인정보' },
    ...s.presets,
  }
  return (
    <>
      <div className="page-title">
        <div>
          <h1>{exam ? '모의고사' : '맞춤 문제은행'}</h1>
          <p>
            {exam
              ? '시험 범위와 제한 시간을 정해 실전처럼 연습하세요.'
              : '과목과 조건을 조합해 나만의 문제 세트를 만드세요.'}
          </p>
        </div>
      </div>
      <section className="panel filter">
        <div className="section-title">
          <h2>
            <SlidersHorizontal />
            출제 조건
          </h2>
          <button className="link" onClick={() => set(defaults())}>
            초기화
          </button>
        </div>
        <label>
          필터 프리셋
          <select
            value=""
            onChange={(e) => {
              if (e.target.value)
                set({ ...defaults(), ...presets[e.target.value] })
            }}
          >
            <option value="">프리셋 선택</option>
            {Object.keys(presets).map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>과목</legend>
          <Toggle
            active={!f.subjects.length}
            onClick={() => put('subjects', [])}
          >
            전체 과목
          </Toggle>
          {vals('subject').map((v) => (
            <Toggle
              key={v}
              active={f.subjects.includes(v)}
              onClick={() => toggle('subjects', v)}
            >
              {v}
            </Toggle>
          ))}
        </fieldset>
        <div className="formgrid">
          {select('region', '시행 구분', ['국가직', '지방직', '기타'])}
          {select('grade', '급수', ['7급', '9급', '기타'])}
          {select('unit', '대분류', vals('unit'))}
          <label>
            키워드
            <input
              placeholder="개념 또는 질문 검색"
              value={f.keyword}
              onChange={(e) => put('keyword', e.target.value)}
            />
          </label>
        </div>
        <button className="link" onClick={() => more(!extra)}>
          <ListFilter size={16} />
          {extra ? '상세 조건 접기' : '상세 조건 펼치기'}
        </button>
        {extra && (
          <>
            <div className="formgrid">
              {select('exam', '시험명', vals('exam'))}
              {select('topic', '세부분류', vals('topic'))}
              {select('kind', '유형', vals('kind'))}
              {select('image', '이미지', ['포함', '없음'])}
              {(['from', 'to', 'accuracy'] as const).map((k, i) => (
                <label key={k}>
                  {['시작 연도', '종료 연도', '정답률 이하 (%)'][i]}
                  <input
                    type="number"
                    value={f[k]}
                    onChange={(e) => put(k, e.target.value)}
                  />
                </label>
              ))}
            </div>
            <fieldset>
              <legend>풀이 기록</legend>
              {recordOptions.map((v) => (
                <Toggle
                  key={v}
                  active={f.records.includes(v)}
                  onClick={() => toggle('records', v)}
                >
                  {v}
                </Toggle>
              ))}
            </fieldset>
            <div className="inline">
              <input
                placeholder="새 프리셋 이름"
                aria-label="새 프리셋 이름"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <button
                className="secondary"
                disabled={!name.trim()}
                onClick={() => {
                  update((v) => ({
                    ...v,
                    presets: { ...v.presets, [name.trim()]: { ...f } },
                  }))
                  setName('')
                  notify('프리셋을 저장했습니다.')
                }}
              >
                <Save size={16} />
                저장
              </button>
            </div>
          </>
        )}
        <div className="inline">
          {(['unique', 'warnings'] as const).map((k, i) => (
            <label className="check" key={k}>
              <input
                type="checkbox"
                checked={f[k]}
                onChange={(e) => put(k, e.target.checked)}
              />
              {['중복 제외', '경고 문항 포함'][i]}
            </label>
          ))}
          <label className="check">
            <input
              type="checkbox"
              checked={shuffle}
              onChange={(e) => mix(e.target.checked)}
            />
            안전한 선지 섞기
          </label>
        </div>
        <div className="formgrid">
          {select('sort', '출제 순서', [
            '무작위',
            '최신 연도순',
            '오래된 연도순',
            '정답률 낮은 순',
            '최근에 풀지 않은 순',
            '평균 풀이 시간이 긴 순',
          ])}
          <label>
            문항 수
            <input
              type="number"
              min="1"
              max={rows.length}
              value={f.count}
              onChange={(e) => put('count', e.target.value)}
            />
          </label>
          {exam && (
            <label>
              제한 시간 (분)
              <input
                type="number"
                min="1"
                value={mins}
                onChange={(e) => time(e.target.value)}
              />
            </label>
          )}
        </div>
        <div className="between">
          <strong>
            {rows.length.toLocaleString()}문항 <small>조건 일치</small>
          </strong>
          <button
            className="primary"
            disabled={
              !rows.length ||
              !Number.isInteger(+f.count) ||
              +f.count < 1 ||
              (exam && +mins < 1)
            }
            onClick={() =>
              start(
                (f.sort === '무작위' ? shuffled(rows) : rows).slice(
                  0,
                  +f.count,
                ),
                exam ? '맞춤 모의고사' : '맞춤 문제 풀이',
                exam ? 'exam' : 'study',
                exam ? +mins * 60000 : 0,
                shuffle,
              )
            }
          >
            <Play size={16} />
            {Math.min(rows.length, Math.max(0, +f.count))}문항 시작
          </button>
        </div>
      </section>
      <section className="panel">
        <h2>
          <BookOpen />
          문항 미리보기
        </h2>
        {rows.slice(0, page * 15).map((q) => (
          <Link key={q.id} className="list-row" to={'/question/' + q.id}>
            <div>
              <small>
                {q.subject} · {q.year} · {q.region}
              </small>
              <p>{q.title}</p>
            </div>
            <ChevronRight size={17} />
          </Link>
        ))}
        {!rows.length && (
          <p>조건에 맞는 문항이 없습니다. 필터를 조정해 보세요.</p>
        )}
        {rows.length > page * 15 && (
          <button className="secondary" onClick={() => setPage(page + 1)}>
            더 보기
          </button>
        )}
      </section>
    </>
  )
}
