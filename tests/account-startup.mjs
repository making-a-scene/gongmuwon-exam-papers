// Exercise the real auth client and workspace bootstrap with a local HTTP
// double for email sign-in and a deliberately stalled sync response.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
const endpoint = 'http://127.0.0.1:54983'
const server = await createServer({
  cacheDir: mkdtempSync(join(tmpdir(), 'lab-vite-auth-')),
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(endpoint),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(
      'test-publishable-key',
    ),
  },
  server: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
})
await server.listen()
const base = 'http://127.0.0.1:' + server.httpServer.address().port
const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || (existsSync(mac) ? mac : undefined),
})
try {
  const page = await browser.newPage(),
    uid = crypto.randomUUID(),
    email = 'learner@example.test'
  const user = {
    id: uid,
    aud: 'authenticated',
    role: 'authenticated',
    email,
    email_confirmed_at: new Date().toISOString(),
    app_metadata: { provider: 'email' },
    user_metadata: {},
    created_at: new Date().toISOString(),
  }
  let rpcCount = 0
  await page.route(endpoint + '/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/auth/v1/token')
      return route.fulfill({
        json: {
          access_token: 'test-token',
          token_type: 'bearer',
          expires_in: 3600,
          refresh_token: 'test-refresh',
          user,
        },
      })
    if (path === '/auth/v1/user') return route.fulfill({ json: user })
    if (path === '/rest/v1/rpc/study_sync') {
      rpcCount++
      return
    }
    return route.abort()
  })
  await page.goto(base + '/settings')
  await page.getByRole('button', { name: '로그인', exact: true }).waitFor()
  await page.evaluate(
    async ({ uid }) => {
      const db = await new Promise((r) => {
        const req = indexedDB.open('gichul-lab')
        req.onsuccess = () => r(req.result)
      })
      const tx = db.transaction('profiles', 'readwrite')
      tx.objectStore('profiles').put(
        {
          data: { version: 1, sessions: [], settings: { dark: true } },
          rev: 7,
          dirty: false,
        },
        uid,
      )
      await new Promise((r, j) => {
        tx.oncomplete = r
        tx.onerror = j
      })
      db.close()
    },
    { uid },
  )
  await page.getByLabel('이메일', { exact: true }).fill(email)
  await page.getByLabel('비밀번호', { exact: true }).fill('test-only-password')
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await page
    .getByRole('button', { name: '로그아웃' })
    .waitFor({ timeout: 5000 })
  await page.waitForFunction(
    () => document.documentElement.dataset.theme === 'dark',
  )
  await page.reload()
  await page
    .getByRole('button', { name: '로그아웃' })
    .waitFor({ timeout: 5000 })
  assert.equal(await page.getByLabel('다크 모드').isChecked(), true)
  await page.goto(base)
  await page
    .getByRole('heading', { name: '학습 대시보드' })
    .waitFor({ timeout: 5000 })
  assert.ok(rpcCount > 0)
  console.log(
    '모의 인증 API · 로그인 직후 및 일반 새로고침 · 동기화 지연 중 계정 기록 로딩 통과',
  )
} finally {
  await browser.close()
  await server.close()
}
