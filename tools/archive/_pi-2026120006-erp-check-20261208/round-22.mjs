// 生产服务器截图 v11:正式库登录(带守卫)+ 校验命中目标单后截图
const task = await taskSpace('pi-2026120006-shot-r22')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)
const PO = 'YJ-20261123-05'

await page.goto('about:blank', { timeout: 20000 })
await page.waitForTimeout(600)
await page.goto('http://36.140.66.163:8090/', { timeout: 40000 })
await page.waitForTimeout(3000)
await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear() } catch (e) {} })
await page.goto('http://36.140.66.163:8090/', { timeout: 40000 })
await page.waitForTimeout(6000)

// 若有工厂下拉,选正式库
await page.evaluate(() => {
  const sels = [...document.querySelectorAll('.el-select')]
  if (sels.length) (sels[0].querySelector('.el-input__inner') || sels[0]).click()
})
await page.waitForTimeout(1200)
const optPicked = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
  const names = items.map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim())
  const hit = items.find((e) => /YINJIA-MES/.test(e.textContent || '') && !/测试/.test(e.textContent || ''))
  if (hit) hit.click()
  return { names, picked: !!hit }
})
log('工厂:', JSON.stringify(optPicked))
await page.waitForTimeout(800)

const filled = await page.evaluate(() => {
  const setV = (el, v) => {
    if (!el) return false
    const d = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')
    d.set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }
  const ins = [...document.querySelectorAll('input')].filter((i) => i.offsetParent !== null)
  const a = setV(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
  const p = setV(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
  if (btn) btn.click()
  return { account: a, password: p, button: !!btn, inputs: ins.length }
})
log('登录表单:', JSON.stringify(filled))
await page.waitForTimeout(9000)

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(9000)

let idx = -1
for (let p = 1; p <= 8; p++) {
  idx = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
    .findIndex((tr) => (tr.textContent || '').includes('YJ-20261123-05')))
  if (idx >= 0) { log(`第 ${p} 页,行序 ${idx}`); break }
  const next = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.btn-next')].find((x) => !x.disabled)
    if (!b) return false
    b.click(); return true
  })
  if (!next) break
  await page.waitForTimeout(3500)
}
if (idx < 0) { console.log('未找到目标行'); await task.finish({ keep: [] }) }

// 勾选目标行(这是生单的作用对象)
const chk = await page.evaluate((i) => {
  const tr = document.querySelectorAll('tbody tr')[i]
  if (!tr) return { ok: false }
  for (const other of document.querySelectorAll('tbody tr')) {
    const ip = other.querySelector('.el-checkbox__original, input[type=checkbox]')
    if (other !== tr && ip && ip.checked) other.querySelector('.el-checkbox__inner')?.click()
  }
  const inp = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
  if (!inp || !inp.checked) tr.querySelector('.el-checkbox__inner')?.click()
  return { ok: true }
}, idx)
log('勾选:', JSON.stringify(chk))
await page.waitForTimeout(2500)

const selected = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
  .filter((tr) => {
    const i = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
    return i && i.checked
  }).map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40)))
log('已勾选:', JSON.stringify(selected))

await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  ;(span?.closest('.el-dropdown') || span?.parentElement)?.click()
})
await page.waitForTimeout(10000)

const dump = await page.evaluate(() => {
  const t = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null).pop()
  if (!t) return { dialog: false }
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rows = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')]
    .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
  return { dialog: true, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, rows }
})
console.log(JSON.stringify(dump, null, 2))
log('标题命中目标 =', String(dump?.title || '').includes(PO))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(700)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-22.png' })
await task.finish({ keep: [] })
