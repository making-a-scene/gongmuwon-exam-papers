import { it, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import {
  empty,
  startSession,
  grade,
  blankNote,
  type Question,
} from '../src/domain'
it('PostgreSQL에서 격리·회차 보존·낙관적 동시성·중복 제출을 검증한다', async () => {
  const db = new PGlite()
  try {
    const a = crypto.randomUUID(),
      b = crypto.randomUUID()
    await db.exec(
      `create schema auth; create role authenticated; create role anon; create table auth.users(id uuid primary key); insert into auth.users values('${a}'),('${b}'); create function auth.uid() returns uuid language sql stable as $$ select current_setting('app.uid',true)::uuid $$; grant usage on schema auth to authenticated;`,
    )
    await db.exec(readFileSync('supabase/migrations/001_learning.sql', 'utf8'))
    await db.exec(`set role authenticated; set app.uid='${a}'`)
    const rpc = async (rev: number, p: unknown) =>
      (
        await db.query<{ data: { revision: number; payload: unknown } }>(
          'select public.study_sync($1,$2::jsonb) data',
          [rev, p === null ? null : JSON.stringify(p)],
        )
      ).rows[0].data
    const s = empty()
    const q: Question = {
      id: 'q',
      body: [],
      choices: [{ id: 1, html: '', images: [] }],
      answers: [1],
      safe: false,
      book: '가',
      number: 1,
      source: '정답표',
      figure: '',
    }
    const x = startSession('연습', [q], 'study', false, 0)
    x.items = [grade({ ...x.items[0], answer: 1 }, q)]
    s.sessions = [x]
    s.notes.q = { ...blankNote(), star: true }
    s.presets.test = { sort: '무작위' }
    expect((await rpc(0, s)).payload).toEqual(s)
    await expect(rpc(0, s)).rejects.toThrow(/revision_conflict/)
    expect((await rpc(1, s)).payload).toEqual(s)
    expect(
      (await db.query('select * from public.study_attempts')).rows,
    ).toHaveLength(1)
    const token = crypto.randomUUID()
    const send = () =>
      db.query<{ data: { revision: number } }>(
        'select public.study_sync(2,$1::jsonb,$2,$3,true) data',
        [
          JSON.stringify({ ...s, sessions: [], notes: {}, presets: {} }),
          a,
          token,
        ],
      )
    expect((await send()).rows[0].data.revision).toBe(3)
    expect((await send()).rows[0].data.revision).toBe(3)
    expect((await rpc(0, null)).payload).toEqual(s)
    await expect(
      db.query('select public.study_sync(0,null,$1)', [b]),
    ).rejects.toThrow(/login_required/)
    await db.exec(`set app.uid='${b}'`)
    expect((await rpc(0, null)).payload).toBeNull()
    expect(
      (await db.query('select * from public.study_attempts')).rows,
    ).toHaveLength(0)
    await expect(
      db.exec(
        `insert into public.study_notes values ('${a}','other','{}',false,false)`,
      ),
    ).rejects.toThrow(/row-level security/)
    await db.exec('set role anon')
    await expect(db.exec('select public.study_sync(0,null)')).rejects.toThrow(
      /permission denied/,
    )
  } finally {
    await db.close()
  }
}, 30000)
