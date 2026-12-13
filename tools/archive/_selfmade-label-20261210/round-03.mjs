// round-03: ① 录入页横向滚到二维码列，截标识卡预览；② 查询页「打印二维码」弹窗（标识卡预览）截图。
// 只读：不保存单据、不点打印（打印会弹浏览器打印对话框，改由 round-02 的卡面 HTML 真渲染取证）。
const DIR = 'C:/Users/vigna/ego/selfmade-label-20261210'
const task = await taskSpace('selfmade-label-20261210')
const page = task.page('p1')
const { writeFileSync } = await import('node:fs')

async function shot(name) {
  await page.waitForTimeout(400)
  await page.screenshot({ path: DIR + '/' + name })
}

// ── ① 录入页：填表 → 横向滚动到最右 → 截图（二维码列在 1253px 处，默认视口看不到）──
await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(3000)
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const byPh = (kw) => ins.find((i) => (i.placeholder || '').includes(kw))
  setVal(byPh('BK1-D/10'), 'BK1-D/10')
  setVal(byPh('261025'), '261025')
  setVal(byPh('25.5'), '12.5')
})
await page.waitForTimeout(2000)
const scrolled = await page.evaluate(() => {
  const pageEl = document.querySelector('.sme-page')
  const docEl = document.scrollingElement
  window.scrollTo(900, 0)
  return {
    docScrollWidth: docEl ? docEl.scrollWidth : null,
    docClientWidth: docEl ? docEl.clientWidth : null,
    pageScrollWidth: pageEl ? pageEl.scrollWidth : null,
    pageClientWidth: pageEl ? pageEl.clientWidth : null,
    afterScrollX: window.scrollX,
  }
})
console.log(JSON.stringify(scrolled, null, 2))
await shot('round-03-entry-card.png')

// 卡片元素级截图（CDP clip，按设备像素缩放）
const rect = await page.evaluate(() => {
  const el = document.querySelector('.sme-qr-cell')
  const r = el.getBoundingClientRect()
  return { x: r.x, y: r.y, width: r.width, height: r.height }
})
const dpr = await page.evaluate(() => window.devicePixelRatio)
const cap = await page.cdp('Page.captureScreenshot', {
  format: 'png',
  clip: { x: Math.max(0, rect.x), y: Math.max(0, rect.y), width: rect.width, height: rect.height, scale: Math.min(2, dpr || 1) },
})
if (cap && cap.data) writeFileSync(DIR + '/round-03-card-crop.png', Buffer.from(cap.data, 'base64'))

// ── ② 查询页：列表 → 点第一行「打印二维码」→ 标识卡弹窗（不点打印）──
await page.goto('http://localhost:5173/#/rd/selfmadeQuery', { timeout: 60000 })
await page.waitForTimeout(4000)
const queryState = await page.evaluate(() => ({
  rows: document.querySelectorAll('.el-table__body tr').length,
  empty: (document.querySelector('.smq-empty') || {}).textContent || '',
  firstRow: [...document.querySelectorAll('.el-table__body tr')].slice(0, 2).map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120)),
}))
console.log(JSON.stringify(queryState, null, 2))
await shot('round-03-query-list.png')

if (queryState.rows > 0) {
  const clicked = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.el-table__body button')].find((b) => (b.textContent || '').includes('打印二维码'))
    if (!btn) return false
    btn.click()
    return true
  })
  await page.waitForTimeout(1500)
  const dialog = await page.evaluate(() => {
    const d = document.querySelector('.el-dialog')
    if (!d) return { error: 'no dialog' }
    return {
      title: (d.querySelector('.el-dialog__title') || {}).textContent || '',
      rows: [...d.querySelectorAll('.smq-label-row')].map((r) => ({
        k: (r.querySelector('.k') || {}).textContent || '',
        v: (r.querySelector('.v') || {}).textContent || '',
      })),
      hasImg: !!d.querySelector('.smq-label-qr img'),
      text: (d.querySelector('.smq-label-text') || {}).textContent || '',
      buttons: [...d.querySelectorAll('button')].map((b) => (b.textContent || '').trim()),
    }
  })
  console.log(JSON.stringify({ clicked, dialog }, null, 2))
  await shot('round-03-query-dialog.png')
  // 关弹窗（不打印）
  await page.evaluate(() => {
    const d = document.querySelector('.el-dialog')
    const btn = d && [...d.querySelectorAll('button')].find((b) => (b.textContent || '').includes('关闭'))
    if (btn) btn.click()
  })
}
