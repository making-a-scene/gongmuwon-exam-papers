// Simulate a static host that canonicalizes /index.html, with an existing
// browser profile. No external server, credentials or deployment is required.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { join, extname, resolve, sep } from 'node:path'
import { chromium } from 'playwright-core'

const root = resolve('dist'),
  testIds = [
    'PRB-CF145BFC41D38A5E-Q16',
    'PRB-0F2707B2825F01DB-Q14',
    'PRB-4728DBA5AD8B0112-Q6',
  ]
const host = createServer((req, res) => {
  const pathname = decodeURIComponent(
    new URL(req.url, 'http://localhost').pathname,
  )
  if (pathname === '/index.html') {
    res.writeHead(308, { Location: '/' }).end()
    return
  }
  let path = join(root, pathname)
  if (!path.startsWith(root + sep) && path !== root) {
    res.writeHead(404).end()
    return
  }
  if (!extname(path)) path = join(root, 'index.html')
  if (!existsSync(path)) {
    res.writeHead(404).end()
    return
  }
  const types = {
    '.js': 'text/javascript',
    '.html': 'text/html',
    '.css': 'text/css',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
  }
  res
    .writeHead(200, {
      'Content-Type': types[extname(path)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    })
    .end(readFileSync(path))
})
await new Promise((r) => host.listen(0, '127.0.0.1', r))
const base = 'http://127.0.0.1:' + host.address().port
const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || (existsSync(mac) ? mac : undefined),
})
try {
  const ctx = await browser.newContext({
    viewport: { width: 800, height: 1280 },
    hasTouch: true,
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(7000)
  await page.goto(base)
  await page.getByRole('heading', { name: '학습 대시보드' }).waitFor()
  await page.evaluate(() => navigator.serviceWorker.ready)
  const ids = [
    ...new Set([
      ...testIds,
      ...JSON.parse(readFileSync('public/bank/index.json'))
        .slice(0, 150)
        .map((m) => m.id),
    ]),
  ]
  await page.evaluate(async (ids) => {
    const db = await new Promise((r) => {
      const req = indexedDB.open('gichul-lab')
      req.onsuccess = () => r(req.result)
    })
    const session = {
      id: 'tablet',
      title: '태블릿 검증',
      mode: 'exam',
      index: 0,
      started: new Date().toISOString(),
      finished: '',
      limit: 0,
      paused: false,
      items: ids.map((id) => ({
        id,
        order: [1, 2, 3, 4],
        answer: null,
        eliminated: [],
        confidence: '',
        ms: 0,
        graded: false,
        correct: false,
        at: '',
      })),
    }
    const tx = db.transaction('profiles', 'readwrite')
    tx.objectStore('profiles').put(
      { version: 1, sessions: [session], settings: { font: 19 } },
      'local',
    )
    await new Promise((r, j) => {
      tx.oncomplete = r
      tx.onerror = j
    })
    db.close()
  }, ids)
  await page.goto(base + '/solve/tablet')
  await page.getByRole('heading', { name: '태블릿 검증' }).waitFor()
  await page.reload()
  const list = page.getByRole('region', { name: '문항 번호' })
  await list.waitFor()
  for (const viewport of [
    { width: 800, height: 1280 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport)
    const note = await page.getByLabel('개인 메모').boundingBox()
    assert.ok(note.y >= 0 && note.y + note.height < viewport.height)
    const y = await page.evaluate(() => scrollY)
    await list.hover()
    await page.mouse.wheel(0, 3000)
    await page.waitForFunction(
      () => document.querySelector('.numbers').scrollTop > 0,
    )
    await page.mouse.wheel(0, 3000)
    await page.waitForTimeout(160)
    assert.equal(await page.evaluate(() => scrollY), y)
    await list.evaluate((el) => (el.scrollTop = 0))
  }
  const choices = page.locator('.answers')
  assert.equal(await choices.locator('tbody tr').count(), 16)
  await list.getByRole('button', { name: '2', exact: true }).click()
  await choices.locator('math').first().waitFor()
  assert.equal(await choices.locator('msub').count(), 8)
  await list.getByRole('button', { name: '3', exact: true }).click()
  await choices.locator('msup').waitFor()
  await page.getByRole('button', { name: '보기 및 필기 도구' }).click()
  await page.getByRole('button', { name: '펜', exact: true }).click()
  const number = page.getByRole('button', { name: '1번 선택', exact: true })
  await number.click()
  await page.locator('[aria-label="1번 선택"][aria-pressed=true]').waitFor()
  await choices.locator('.choice-content').nth(2).tap()
  await page.locator('[aria-label="3번 선택"][aria-pressed=true]').waitFor()
  const ink = page.locator('.question-body .ink-layer').first()
  await ink.scrollIntoViewIfNeeded()
  const box = await ink.boundingBox(),
    cdp = await ctx.newCDPSession(page)
  const y = await page.evaluate(() => scrollY)
  const point = {
    x: Math.round(box.x + 10),
    y: Math.round(box.y + 5),
    pointerType: 'pen',
    button: 'left',
  }
  await cdp.send('Input.dispatchMouseEvent', {
    ...point,
    type: 'mousePressed',
    buttons: 1,
    clickCount: 1,
  })
  await cdp.send('Input.dispatchMouseEvent', {
    ...point,
    x: point.x + 40,
    y: point.y + 10,
    type: 'mouseMoved',
    buttons: 1,
  })
  await cdp.send('Input.dispatchMouseEvent', {
    ...point,
    x: point.x + 40,
    y: point.y + 10,
    type: 'mouseReleased',
    buttons: 0,
    clickCount: 1,
  })
  await ink.locator('polyline').first().waitFor({ state: 'attached' })
  assert.equal(await page.evaluate(() => scrollY), y)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: point.x, y: point.y + 10 }],
  })
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: point.x, y: point.y - 65 }],
  })
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  })
  await page.waitForFunction((before) => scrollY > before, y)
  await page.getByRole('button', { name: '보기 및 필기 도구' }).click()
  await choices.locator('.choice-content').nth(1).click()
  await page.locator('[aria-label="2번 선택"][aria-pressed=true]').waitFor()
  await ctx.setOffline(true)
  await page.reload()
  await page.locator('[aria-label="2번 선택"][aria-pressed=true]').waitFor()
  await page
    .locator('.question-body polyline')
    .first()
    .waitFor({ state: 'attached' })
  await ctx.setOffline(false)
  // Opening another tab and writing a newer profile should rebase the stale
  // tab on its next edit and keep the UI usable without clearing storage.
  await page.evaluate(async () => {
    const name = (await caches.keys()).find((name) => name.startsWith('lab-'))
    const cache = await caches.open(name)
    await cache.put(
      '/',
      new Response('<h1>이전 배포</h1>', {
        headers: { 'Content-Type': 'text/html' },
      }),
    )
  })
  await page.goto(base + '/settings')
  const other = await ctx.newPage()
  await other.goto(base + '/settings')
  const dark = other.getByLabel('다크 모드')
  await dark.click()
  await other.waitForFunction(
    () => document.documentElement.dataset.theme === 'dark',
  )
  await page.getByLabel('다크 모드').click()
  await page.getByRole('status').filter({ hasText: '최신 기록' }).waitFor()
  await page.getByLabel('다크 모드').click()
  await page.waitForFunction(
    () => document.documentElement.dataset.theme === 'light',
  )
  await other.close()
  await page.evaluate(async () => {
    const db = await new Promise((r) => {
      const req = indexedDB.open('gichul-lab')
      req.onsuccess = () => r(req.result)
    })
    const tx = db.transaction('profiles', 'readwrite'),
      store = tx.objectStore('profiles'),
      req = store.get('local')
    req.onsuccess = () => {
      const row = req.result
      row.data.sessions.push({ broken: true })
      store.put(row, 'local')
    }
    await new Promise((r, j) => {
      tx.oncomplete = r
      tx.onerror = j
    })
    db.close()
    const name = (await caches.keys()).find((name) => name.startsWith('lab-'))
    await (
      await caches.open(name)
    ).put('/bank/index.json', new Response('<html>old shell</html>'))
  })
  await page.reload()
  await page.getByRole('button', { name: '원본 보관 후 복구' }).click()
  await page.getByRole('button', { name: '복구 전 원본 내려받기' }).waitFor()
  await page.goto(base + '/solve/tablet')
  await page.locator('[aria-label="2번 선택"][aria-pressed=true]').waitFor()
  console.log(
    '기존 기록 재진입, 탭 충돌 복구, 배포형 오프라인 경로, 태블릿 목록 스크롤, 3개 원문, 펜·터치·답안 전환 통과',
  )
} finally {
  await browser.close()
  host.close()
}
