import { useEffect, useRef, useState } from 'react'
import { useLab } from './context'
import { question } from './data'
import { auth, localData, archiveCount, exportRawProfile } from './storage'
import { dbSchema, day } from './domain'
export function Settings() {
  const { s, all, email, keyId, update, notify, synchronize } = useLab(),
    [mail, setMail] = useState(''),
    [pass, setPass] = useState(''),
    [busy, setBusy] = useState(false),
    file = useRef<HTMLInputElement>(null)
  const [archives, setArchives] = useState(0)
  useEffect(() => {
    archiveCount(keyId)
      .then(setArchives)
      .catch(() => {})
  }, [keyId])
  async function merge(input: unknown) {
    const incoming = dbSchema.parse(input),
      ids = new Set(all.map((q) => q.id))
    if (incoming.sessions.some((ss) => ss.items.some((i) => !ids.has(i.id))))
      throw Error('현재 문제은행에 없는 문항이 있습니다.')
    const lookup = new Map(all.map((m) => [m.id, m]))
    await Promise.all(
      incoming.sessions.flatMap((session) =>
        session.items.map(async (item) => {
          const q = await question(lookup.get(item.id)!)
          if (
            item.order.length !== q.choices.length ||
            !q.choices.every((c) => item.order.includes(c.id)) ||
            (item.answer !== null && !item.order.includes(item.answer))
          )
            throw Error('백업의 선택지 정보가 현재 원문과 다릅니다.')
        }),
      ),
    )
    const old = new Map(dbSchema.parse(s).sessions.map((x) => [x.id, x]))
    for (const x of incoming.sessions) {
      const prev = old.get(x.id)
      if (prev && JSON.stringify(prev) !== JSON.stringify(x))
        throw Error(
          '같은 회차에 서로 다른 기록이 있어 가져오기를 중단했습니다.',
        )
      old.set(x.id, x)
    }
    update((v) => ({
      ...v,
      sessions: [...old.values()].sort((a, b) =>
        b.started.localeCompare(a.started),
      ),
      settings: incoming.settings,
      notes: { ...incoming.notes, ...v.notes },
      presets: { ...incoming.presets, ...v.presets },
    }))
    notify('기록을 병합했습니다.')
  }
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      const errors: Record<string, string> = {
        invalid_credentials: '이메일 또는 비밀번호를 확인하세요.',
        email_not_confirmed: '이메일 인증을 먼저 완료하세요.',
        user_already_exists: '이미 등록된 이메일입니다.',
        weak_password: '더 긴 비밀번호를 입력하세요.',
        over_email_send_rate_limit: '잠시 후 다시 시도하세요.',
      }
      const code =
        e && typeof e === 'object' && 'code' in e ? String(e.code) : ''
      notify(
        errors[code] ??
          (e instanceof SyntaxError ||
          (e instanceof Error && e.name === 'ZodError')
            ? '기출연구실 JSON 백업 파일의 형식을 확인하세요.'
            : e instanceof Error && /[가-힣]/.test(e.message)
              ? e.message
              : '요청을 완료하지 못했습니다. 입력 내용과 연결 상태를 확인하세요.'),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="page-title">
        <div>
          <h1>설정</h1>
          <p>학습 환경과 데이터 보관 방식을 관리하세요.</p>
        </div>
      </div>
      <section className="panel">
        <h2>계정 및 동기화</h2>
        <p>
          {keyId === 'local'
            ? '로컬 모드 · 이 브라우저에 학습 기록을 저장합니다.'
            : email}
        </p>
        {auth ? (
          keyId === 'local' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                run(async () => {
                  const { error } = await auth!.auth.signInWithPassword({
                    email: mail,
                    password: pass,
                  })
                  if (error) throw error
                })
              }}
            >
              <div className="formgrid">
                <label>
                  이메일
                  <input
                    type="email"
                    required
                    value={mail}
                    onChange={(e) => setMail(e.target.value)}
                  />
                </label>
                <label>
                  비밀번호
                  <input
                    type="password"
                    required
                    value={pass}
                    onChange={(e) => setPass(e.target.value)}
                  />
                </label>
              </div>
              <div className="inline">
                <button className="primary" disabled={busy}>
                  로그인
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const { error } = await auth!.auth.signUp({
                        email: mail,
                        password: pass,
                      })
                      if (error) throw error
                      notify('가입 요청을 접수했습니다. 이메일을 확인하세요.')
                    })
                  }
                >
                  회원가입
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    run(async () => {
                      const { error } = await auth!.auth.signInWithOAuth({
                        provider: 'google',
                      })
                      if (error) throw error
                    })
                  }
                >
                  Google 로그인
                </button>
              </div>
            </form>
          ) : (
            <div className="inline">
              <button
                className="primary"
                onClick={() => run(() => synchronize())}
              >
                지금 동기화
              </button>
              <button
                className="secondary"
                onClick={() => run(async () => merge(await localData()))}
              >
                로컬 기록 가져오기
              </button>
              <button
                className="secondary"
                onClick={() => {
                  if (
                    window.confirm(
                      '이 기기의 미동기화 변경을 서버 기록으로 교체할까요? 먼저 백업할 수 있습니다.',
                    )
                  )
                    run(() => synchronize(true))
                }}
              >
                서버 기록 불러오기
              </button>
              <button
                className="secondary"
                onClick={() =>
                  run(async () => {
                    const { error } = await auth!.auth.signOut()
                    if (error) throw error
                  })
                }
              >
                로그아웃
              </button>
            </div>
          )
        ) : (
          <p className="muted">
            Supabase 연결 후 이메일 로그인과 기기 간 동기화를 사용할 수
            있습니다.
          </p>
        )}
      </section>
      <section className="panel">
        <h2>풀이 환경</h2>
        {(['dark', 'source', 'shuffle'] as const).map((k, i) => (
          <label className="list-row" key={k}>
            {['다크 모드', '풀이 중 출처 표시', '안전한 선지 순서 섞기'][i]}
            <input
              type="checkbox"
              checked={s.settings[k]}
              onChange={(e) =>
                update((v) => ({
                  ...v,
                  settings: { ...v.settings, [k]: e.target.checked },
                }))
              }
            />
          </label>
        ))}
        <label>
          문항 글자 크기 · {s.settings.font}px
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
      </section>
      <section className="panel">
        <h2>복습 주기</h2>
        <div className="formgrid">
          {[
            '오답',
            '찍어서 정답',
            '헷갈림 또는 확신도 미입력 정답',
            '확실하게 정답',
            '연속 2회 확실하게 정답',
            '연속 3회 이상 확실하게 정답',
          ].map((v, i) => (
            <label key={v}>
              {v} (일 후)
              <input
                type="number"
                min="1"
                max="365"
                value={s.settings.days[i]}
                onChange={(e) => {
                  const n = Number(e.target.value)
                  if (Number.isInteger(n) && n >= 1 && n <= 365)
                    update((old) => ({
                      ...old,
                      settings: {
                        ...old.settings,
                        days: old.settings.days.map((d, k) =>
                          k === i ? n : d,
                        ),
                      },
                    }))
                }}
              />
            </label>
          ))}
        </div>
      </section>
      <section className="panel">
        <h2>백업 및 복구</h2>
        <p className="muted">
          회차, 진행 중 답안, 필기와 설정을 JSON으로 보관합니다. 복구 시 회차를
          병합하고 백업의 설정을 적용합니다.
        </p>
        <div className="inline">
          <button
            className="secondary"
            onClick={() => {
              const url = URL.createObjectURL(
                  new Blob([JSON.stringify(s)], { type: 'application/json' }),
                ),
                a = document.createElement('a')
              a.href = url
              a.download = '기출연구실-' + day() + '.json'
              a.click()
              setTimeout(() => URL.revokeObjectURL(url), 1000)
            }}
          >
            JSON 내보내기
          </button>
          <button className="secondary" onClick={() => file.current?.click()}>
            백업 가져오기
          </button>
          {archives > 0 && (
            <button
              className="secondary"
              onClick={() => run(() => exportRawProfile(keyId, true))}
            >
              복구 전 원본 내려받기
            </button>
          )}
          <input
            hidden
            type="file"
            accept=".json"
            ref={file}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) run(async () => merge(JSON.parse(await f.text())))
              e.target.value = ''
            }}
          />
        </div>
      </section>
    </>
  )
}
