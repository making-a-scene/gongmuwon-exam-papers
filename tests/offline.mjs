import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { existsSync, readFileSync } from 'node:fs'
const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const b = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || (existsSync(mac) ? mac : undefined),
})
const ctx = await b.newContext({ viewport: { width: 800, height: 1280 } }),
  p = await ctx.newPage(),
  base = process.env.TEST_URL || 'http://127.0.0.1:4173'
p.on('pageerror', (e) => console.log('화면 오류', e.message))
p.on('requestfailed', (r) => console.log('요청 실패', r.url(), r.failure()))
p.on('console', (m) => {
  if (m.type() === 'error') console.log(m.text())
})
p.setDefaultTimeout(8000)
try {
  await p.goto(base)
  await p.evaluate(() => navigator.serviceWorker.ready)
  await p.reload()
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await ctx.setOffline(true)
  const metas = JSON.parse(readFileSync('public/bank/index.json', 'utf8'))
  const lang = {
    C: /printf\s*\(/,
    Java: /System\.out/,
    Python: /def \w+|print\s*\(/,
  }
  for (const test of ['table', 'sup', 'img', ...Object.keys(lang)]) {
    let q
    for (const m of metas) {
      const row = JSON.parse(readFileSync('public/bank/' + m.chunk)).find(
        (v) => v.id === m.id,
      )
      const fields = [...row.body, ...row.choices]
      if (
        fields.some((x) =>
          test === 'img'
            ? x.images.length
            : lang[test]
              ? lang[test].test(x.html)
              : x.html.includes('<' + test + '>'),
        )
      ) {
        q = m
        break
      }
    }
    assert.ok(q)
    await p.goto(base + '/question/' + q.id)
    await p.getByRole('heading', { name: '문항 상세' }).waitFor()
    if (lang[test])
      assert.match(await p.locator('main').innerText(), lang[test])
    if (test === 'img')
      await p.waitForFunction(
        () => document.querySelector('.detail-block img')?.naturalWidth > 0,
      )
    if (test === 'table' || test === 'sup')
      assert.ok(await p.locator('.rich ' + test).count())
  }
  await p.goto(base)
  await p.getByRole('button', { name: '학습 시작하기' }).click()
  await p.getByRole('button', { name: '보기 및 필기 도구' }).click()
  await p.getByRole('button', { name: '펜', exact: true }).click()
  const target = p.locator('.question-body .ink-layer').first(),
    box = await target.boundingBox()
  await p.mouse.move(box.x + 4, box.y + 8)
  await p.mouse.down()
  await p.mouse.move(box.x + 56, box.y + 12, { steps: 6 })
  await p.mouse.up()
  await p.locator('.ink-layer polyline').first().waitFor({ state: 'attached' })
  await p.reload()
  await p.locator('.ink-layer polyline').first().waitFor({ state: 'attached' })
  await p.setViewportSize({ width: 390, height: 844 })
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  )
  await p.getByRole('button', { name: '일시정지', exact: true }).click()
  await p.getByRole('heading', { name: '학습을 일시정지했습니다' }).waitFor()
  const getMs = () =>
    p.evaluate(async () => {
      const db = await new Promise((r) => {
        const req = indexedDB.open('gichul-lab')
        req.onsuccess = () => r(req.result)
      })
      return new Promise((r) => {
        const req = db
          .transaction('profiles')
          .objectStore('profiles')
          .get('local')
        req.onsuccess = () => {
          db.close()
          r(req.result.data.sessions[0].items[0].ms)
        }
      })
    })
  await p.waitForTimeout(150)
  const paused = await getMs()
  await p.waitForTimeout(1250)
  assert.equal(await getMs(), paused)
  console.log('오프라인 원문·표·수식·이미지·코드·필기·일시정지 확인')
} catch (e) {
  console.error(p.url(), await p.locator('body').innerText())
  throw e
} finally {
  await b.close()
}
