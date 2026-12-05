// 生产服务器截图 v9:强制用「YINJIA-MES(正式库)」登录,再截图
// 根因:v9 之前浏览器 session 停在测试库(YJ_TEST)⇒ 同接口返回的是测试库快照(已送/已退回 全 0)
const task = await taskSpace('pi-2026120006-server-shot-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('about:blank', { timeout: 20000 })
await page.waitForTimeout(600)
await page.goto('http://36.140.66.163:8090/', { timeout: 40000 })
await page.waitForTimeout(2500)

// 清掉会话,强制回登录页
await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear() } catch (e) {} })
await page.goto('http://36.140.66.163:8090/', { timeout: 40000 })
await page.waitForTimeout(5000)

// 打印登录页上的选择器,便于确认工厂下拉
const ui = await page.evaluate(() => ({
  selects: [...document.querySelectorAll('.el-select')].map((s) => (s.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40)),
  inputs: [...document.querySelectorAll('input')].filter((i) => i.offsetParent !== null).map((i) => i.placeholder || i.type),
  buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, '')).filter(Boolean).slice(0, 10),
}))
log('登录页:', JSON.stringify(ui))

// 选正式库工厂
const picked = await page.evaluate(() => {
  const sels = [...document.querySelectorAll('.el-select')]
  if (!sels.length) return { ok: false, why: '无 el-select' }
  const t = sels[0].querySelector('.el-input__inner') || sels[0]
  t.click()
  return { ok: true }
})
log('点工厂下拉:', JSON.stringify(picked))
await page.waitForTimeout(1200)

const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')]
  .filter((e) => e.offsetParent !== null).map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim()))
log('工厂选项:', JSON.stringify(opts))

const chose = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
  // 正式库 = 名字里不含「测试」的那个
  const hit = items.find((e) => /YINJIA-MES/.test(e.textContent || '') && !/测试/.test(e.textContent || ''))
  if (!hit) return { ok: false }
  hit.click()
  return { ok: true, text: (hit.textContent || '').replace(/\s+/g, ' ').trim() }
})
log('选工厂:', JSON.stringify(chose))
await page.waitForTimeout(900)

// 账号密码 + 进入
await page.evaluate(() => {
  const set = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')].filter((i) => i.offsetParent !== null)
  set(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
  set(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
  ;[...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))?.click()
})
await page.waitForTimeout(8000)

const hdr = await page.evaluate(() => (document.body.textContent || '').replace(/\s+/g, ' ').slice(0, 120))
log('登录后页面片段:', hdr)

// 进采购订单 → 找到目标行 → 生单
await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(9000)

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

const dump = await page.evaluate(() => {
  const t = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  if (!t) return { dialog: false }
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rows = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')]
    .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
  return { dialog: true, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, rows }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(700)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-20.png' })
await task.finish({ keep: [] })
