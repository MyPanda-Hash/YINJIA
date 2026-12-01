/**
 * round-04.mjs — 诊断:左栏「共有数据 0 条」是环境问题还是我改的东西(2026-12-02)
 *
 * 先落到应用页面(page.fetch 是同源 window.fetch,必须站在 5173 上),再直接打接口:
 *   ① /api/px/getPanelConfig(QC_RECV / QC_INSP)
 *   ② /api/px/queryFormDataList(QC_RECV / QC_INSP,pageSize=5)
 * 目的:区分「后端 500 / 0 行」与「我改的左栏渲染」—— 只要接口本来有行、左栏空白,才是我改坏了。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'

async function shot(name) {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) {
      await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    }
    await page.waitForTimeout(400)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path: `${OUT}/${name}.png` })
}

async function loginIfNeeded() {
  const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
  if (!atLogin) return false
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
    const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (acc) setVal(acc, 'admin')
    if (pwd) setVal(pwd, '123456')
  })
  await page.waitForTimeout(700)
  const needFactory = await page.evaluate(() => (document.body.innerText || '').includes('请选择登录工厂'))
  if (needFactory) {
    await page.click('.el-select')
    await page.waitForTimeout(700)
    await page.click('.el-select-dropdown__item')
    await page.waitForTimeout(400)
  }
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4500)
  return true
}

await page.goto('http://localhost:5173/?mobile=0#/panelx/list/QC_RECV', { timeout: 40000 })
await page.waitForTimeout(2500)
await loginIfNeeded()
await page.goto('http://localhost:5173/?mobile=0#/panelx/list/QC_RECV', { timeout: 40000 })
await page.waitForTimeout(4000)

const env = await page.evaluate(() => ({
  url: location.href,
  hash: location.hash,
  factoryText: (document.querySelector('.topbar')?.innerText || '').replace(/\s+/g, ' ').slice(0, 70),
}))
console.log('=== 环境 ===')
console.log(JSON.stringify(env, null, 2))

const cfg = await page.fetch('/api/px/getPanelConfig?panelCode=QC_RECV', { timeout: 15000 })
console.log('=== getPanelConfig(QC_RECV) status ===', cfg.status)
console.log(String(cfg.body).slice(0, 500))

const list = await page.fetch('/api/px/queryFormDataList', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ panelCode: 'QC_RECV', condition: {}, pageNo: 1, pageSize: 5 }),
  timeout: 25000,
})
console.log('=== queryFormDataList(QC_RECV) status ===', list.status)
console.log(String(list.body).slice(0, 900))

const cfg2 = await page.fetch('/api/px/getPanelConfig?panelCode=QC_INSP', { timeout: 15000 })
console.log('=== getPanelConfig(QC_INSP) status ===', cfg2.status)
console.log(String(cfg2.body).slice(0, 400))

const list2 = await page.fetch('/api/px/queryFormDataList', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ panelCode: 'QC_INSP', condition: {}, pageNo: 1, pageSize: 5 }),
  timeout: 25000,
})
console.log('=== queryFormDataList(QC_INSP) status ===', list2.status)
console.log(String(list2.body).slice(0, 900))

await shot('round-04-state')

await task.finish({ keep: [] })
