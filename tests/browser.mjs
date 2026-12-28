import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { existsSync, readFileSync } from 'node:fs'
const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH || (existsSync(mac) ? mac : undefined),
})
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
page.setDefaultTimeout(7000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const url = process.env.TEST_URL || 'http://127.0.0.1:5173'
try {
  await page.goto(url)
  await page.getByRole('heading', { name: '학습 대시보드' }).waitFor()
  for (const [width, height] of [
    [1440, 1000],
    [1280, 800],
    [800, 1280],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
    console.log('대시보드 화면 확인', width, height)
    if (process.env.SCREENSHOT_DIR)
      await page.screenshot({
        path: process.env.SCREENSHOT_DIR + '/home-' + width + '.png',
      })
  }
  await page.getByRole('button', { name: '학습 시작하기' }).click()
  await page.getByRole('button', { name: '1번 선택', exact: true }).click()
  await page.getByRole('button', { name: '확실함', exact: true }).click()
  await page.getByRole('button', { name: '일시정지', exact: true }).click()
  await page.getByRole('heading', { name: '학습을 일시정지했습니다' }).waitFor()
  await page.reload()
  await page.getByRole('button', { name: '다시 시작', exact: true }).click()
  assert.equal(
    await page
      .getByRole('button', { name: '1번 선택', exact: true })
      .getAttribute('aria-pressed'),
    'true',
  )
  await page.getByRole('button', { name: '정답 확인', exact: true }).click()
  await page.locator('.feedback').waitFor()
  await page.getByRole('button', { name: '즐겨찾기', exact: true }).click()
  await page.getByPlaceholder('이 문제에 대한 메모').fill('복습할 개념')
  await page.getByRole('button', { name: '종료 및 채점', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '종료 및 채점' })
    .click()
  await page.getByRole('heading', { name: '채점 결과' }).waitFor()
  await page.goto(url + '/favorites')
  await page.locator('.list-row').first().click()
  await page.getByRole('heading', { name: '나의 학습 기록' }).waitFor()
  assert.equal(await page.getByLabel('개인 메모').inputValue(), '복습할 개념')
  await page.goto(url + '/exam')
  await page.getByLabel('문항 수', { exact: true }).fill('2')
  await page.getByRole('button', { name: '2문항 시작' }).click()
  await page.getByRole('button', { name: '2번 선택', exact: true }).click()
  await page.getByRole('button', { name: '다음 문항' }).click()
  await page.getByRole('button', { name: '이전', exact: true }).click()
  await page
    .locator('button[aria-label="2번 선택"][aria-pressed="true"]')
    .waitFor()
  await page.reload()
  await page.getByRole('button', { name: '2번 선택', exact: true }).waitFor()
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  )
  await page.getByRole('button', { name: '종료 및 채점', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: '종료 및 채점' })
    .click()
  await page.getByRole('heading', { name: '채점 결과' }).waitFor()
  await page.goto(url + '/settings')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'JSON 내보내기' }).click()
  const file = await (await download).path(),
    backup = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(backup.sessions.length, 2)
  const restored = await browser.newPage()
  await restored.goto(url + '/settings')
  await restored.locator('input[type=file]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await restored.getByText('기록을 병합했습니다.').waitFor()
  await restored.goto(url + '/favorites')
  await restored.locator('.list-row').first().click()
  assert.equal(
    await restored.getByLabel('개인 메모').inputValue(),
    '복습할 개념',
  )
  await restored.close()
  assert.deepEqual(errors, [])
  console.log('로컬 학습·메모·즐겨찾기·복구·모의고사 시나리오 통과')
} catch (e) {
  console.error(page.url(), errors, await page.locator('body').innerText())
  throw e
} finally {
  await browser.close()
}
