// 生产服务器截图 v2:精确定位 YJ-20261123-05 → 生单(分批送料)弹窗
// 只截图,不点提交/确定
const task = await taskSpace('pi-2026120006-server-shot-20261208')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
await page.waitForTimeout(7000)

if (await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))) {
  await page.evaluate(() => {
    const set = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    set(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    set(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    ;[...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))?.click()
  })
  await page.waitForTimeout(8000)
  await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 40000 })
  await page.waitForTimeout(7000)
}

// 1) 先看工具栏上有哪些输入框
const inputs = await page.evaluate(() => [...document.querySelectorAll('input')]
  .filter((i) => i.offsetParent !== null)
  .map((i) => ({ ph: i.placeholder || '', cls: i.className.slice(0, 40) })))
log('输入框:', JSON.stringify(inputs).slice(0, 400))

// 2) 找搜索框并回车
const searched = await page.evaluate(() => {
  const ins = [...document.querySelectorAll('input')].filter((i) => i.offsetParent !== null)
  const box = ins.find((i) => /搜索|关键字|单号/.test(i.placeholder || ''))
    || ins.find((i) => (i.closest('.el-input') && !/账号|密码/.test(i.placeholder || '') && i.type !== 'checkbox'))
  if (!box) return { ok: false }
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  set.call(box, 'YJ-20261123-05')
  box.dispatchEvent(new Event('input', { bubbles: true }))
  box.dispatchEvent(new Event('change', { bubbles: true }))
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13, bubbles: true }))
  box.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', keyCode: 13, which: 13, bubbles: true }))
  return { ok: true, ph: box.placeholder || '' }
})
log('搜索:', JSON.stringify(searched))
await page.waitForTimeout(6000)

// 3) 若回车没生效,点「查询」按钮
let has = await page.evaluate(() => [...document.querySelectorAll('tbody tr')].some((tr) => (tr.textContent || '').includes('YJ-20261123-05')))
if (!has) {
  const clicked = await page.evaluate(() => {
    const norm = (s) => (s || '').replace(/\s+/g, '')
    const b = [...document.querySelectorAll('button')].find((x) => norm(x.textContent) === '查询')
    if (!b) return false
    b.click()
    return true
  })
  log('点查询 =', clicked)
  await page.waitForTimeout(6000)
  has = await page.evaluate(() => [...document.querySelectorAll('tbody tr')].some((tr) => (tr.textContent || '').includes('YJ-20261123-05')))
}
const rowsText = await page.evaluate(() => [...document.querySelectorAll('tbody tr')].slice(0, 4)
  .map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90)))
log('命中 =', has, '前几行:', JSON.stringify(rowsText))

// 4) 勾选目标行
const picked = await page.evaluate(() => {
  const trs = [...document.querySelectorAll('tbody tr')]
  // 取消其它勾选,只留目标
  const hit = trs.find((tr) => (tr.textContent || '').includes('YJ-20261123-05'))
  if (!hit) return { ok: false }
  for (const tr of trs) {
    const b = tr.querySelector('.el-checkbox__original, input[type=checkbox]')
    if (b && b.checked && tr !== hit) b.click()
  }
  const b = hit.querySelector('.el-checkbox__original, input[type=checkbox]')
  if (b && !b.checked) b.click()
  return { ok: true }
})
log('勾选:', JSON.stringify(picked))
await page.waitForTimeout(2500)

// 5) 点生单
await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const span = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && norm(e.textContent) === '生单')
  ;(span?.closest('.el-dropdown') || span?.parentElement)?.click()
})
await page.waitForTimeout(4500)

const dump = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  const t = dialogs.find((d) => (d.textContent || '').includes('已退回')) || dialogs[dialogs.length - 1]
  if (!t) return { dialog: false, n: dialogs.length }
  const heads = [...t.querySelectorAll('thead th')].map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const rows = [...t.querySelectorAll('tbody tr')].slice(0, 6).map((tr) => [...tr.querySelectorAll('td')]
    .map((x) => (x.textContent || '').replace(/\s+/g, ' ').trim()))
  return { dialog: true, title: (t.querySelector('.el-dialog__title')?.textContent || '').trim(), heads, rows }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/pi-2026120006-server-shot-20261208/round-11.png' })
await task.finish({ keep: [] })
