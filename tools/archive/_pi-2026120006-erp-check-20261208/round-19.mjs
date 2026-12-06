// 诊断:挂 XMLHttpRequest 探针(前端用 XHR),看弹窗真实请求体与响应
const task = await taskSpace('pi-2026120006-server-shot-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('about:blank', { timeout: 20000 })
await page.waitForTimeout(800)
await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(9000)

await page.evaluate(() => {
  window.__spy = []
  const XO = window.XMLHttpRequest.prototype.open
  const XS = window.XMLHttpRequest.prototype.send
  window.XMLHttpRequest.prototype.open = function (m, u, ...rest) {
    this.__m = m; this.__u = u
    return XO.call(this, m, u, ...rest)
  }
  window.XMLHttpRequest.prototype.send = function (body) {
    this.__b = body
    this.addEventListener('load', function () {
      try {
        if (String(this.__u).includes('batchFlow') || String(this.__u).includes('/px/push')) {
          window.__spy.push({ url: String(this.__u), method: this.__m, body: String(this.__b || '').slice(0, 500), status: this.status, resp: String(this.responseText || '').slice(0, 4000) })
        }
      } catch (e) { /* ignore */ }
    })
    return XS.call(this, body)
  }
})

let idx = -1
for (let p = 1; p <= 8; p++) {
  idx = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
    .findIndex((tr) => (tr.textContent || '').includes('YJ-20261123-05')))
  if (idx >= 0) break
  const next = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.btn-next')].find((x) => !x.disabled)
    if (!b) return false
    b.click(); return true
  })
  if (!next) break
  await page.waitForTimeout(3500)
}
log('目标行序 =', idx)

const sel = `tbody tr:nth-of-type(${idx + 1}) td:nth-of-type(2)`
try { await page.click(sel, { timeout: 8000 }) } catch (e) {
  const box = await page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, sel)
  if (box) {
    await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
    await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 })
  }
}
await page.waitForTimeout(2500)
await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  ;(span?.closest('.el-dropdown') || span?.parentElement)?.click()
})
await page.waitForTimeout(9000)

const spy = await page.evaluate(() => window.__spy)
log('探针条数 =', spy.length)
for (const s of spy) {
  log('URL:', s.url, '|', s.method, '| status:', s.status)
  log('  body:', s.body)
  try {
    const j = JSON.parse(s.resp)
    const lines = j?.data?.lines || []
    log(`  lines=${lines.length}`)
    for (const l of lines) {
      log('    ' + ['行号', '数量', '已送数量', '已退回数量', '剩余数量', '可送上限', '金蝶未入库数量']
        .map((k) => `${k}=${l[k]}`).join(' | '))
    }
  } catch (e) { log('  resp:', s.resp.slice(0, 300)) }
}
await task.finish({ keep: [] })
