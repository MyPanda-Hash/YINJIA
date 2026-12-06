// 生产服务器诊断:在页面里挂 fetch 探针,看「分批送料」弹窗到底请求了什么、拿到什么
const task = await taskSpace('pi-2026120006-server-shot-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('about:blank', { timeout: 20000 })
await page.waitForTimeout(800)
await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(9000)

// 挂探针
await page.evaluate(() => {
  window.__spy = []
  const of = window.fetch
  window.fetch = async function (...args) {
    const res = await of.apply(this, args)
    try {
      const url = typeof args[0] === 'string' ? args[0] : args[0]?.url
      const opt = args[1] || {}
      if (String(url).includes('/px/batchFlow') || String(url).includes('/px/push')) {
        const clone = res.clone()
        const txt = await clone.text()
        window.__spy.push({ url: String(url), body: opt.body || '', status: res.status, resp: txt.slice(0, 4000) })
      }
    } catch (e) { /* 忽略 */ }
    return res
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
for (const s of spy) {
  log('URL:', s.url, '| status:', s.status)
  log('  请求体:', s.body)
  try {
    const j = JSON.parse(s.resp)
    const lines = j?.data?.lines || []
    log(`  返回行数=${lines.length}`)
    for (const l of lines) {
      log('    ' + ['行号', '数量', '已送数量', '已退回数量', '剩余数量', '可送上限', '金蝶未入库数量']
        .map((k) => `${k}=${l[k]}`).join(' | '))
    }
  } catch (e) { log('  解析失败:', s.resp.slice(0, 200)) }
}
log('探针条数 =', spy.length)
await task.finish({ keep: [] })
