/**
 * round-40.mjs — 复现「桌面页签被改成退料单」的损坏状态,验证修复(2026-11-30)
 *
 * 用户报障:已经在我的桌面了,页签仍显示「暂收退料单」(且只剩这一条)。
 * 本轮不等历史成因是否复现,直接**把 pinia 的页签 store 改成那种损坏状态**
 * (只剩一条面板页签、active 也指着面板),然后路由到 #/dashboard,看页签栏:
 *   · 旧代码:栏里就只有「暂收退料单」,读起来像还停在那一页(正是报障截图);
 *   · 新代码:首页页签被 ensureHome() 补回,显示「我的桌面」(active)+「暂收退料单」。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'
const BASE = 'http://36.140.66.163:8090'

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
  await page.waitForTimeout(800)
  const needFactory = await page.evaluate(() => (document.body.innerText || '').includes('请选择登录工厂'))
  if (needFactory) {
    await page.evaluate(() => document.querySelector('.el-select')?.click())
    await page.waitForTimeout(900)
    await page.evaluate(() => {
      const list = [...document.querySelectorAll('.el-select-dropdown__item')]
      const formal = list.find((i) => /YINJIA-MES/.test(i.textContent || '') && !/测试/.test(i.textContent || ''))
      ;(formal || list[0])?.click()
    })
    await page.waitForTimeout(400)
  }
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(7000)
  return true
}

const dump = (label) => page.evaluate((tag) => ({
  tag,
  hash: location.hash,
  tabs: [...document.querySelectorAll('.tabsbar .tab')].map((el) => ({
    title: (el.textContent || '').replace(/\s+/g, ' ').trim(),
    active: el.classList.contains('active'),
    closable: !!el.querySelector('.close'),
  })),
}), label)

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
await page.waitForTimeout(300)
await page.goto(BASE + '/?mobile=0#/dashboard', { timeout: 60000 })
await page.waitForTimeout(3000)
await loginIfNeeded()
await page.goto(BASE + '/?mobile=0#/panelx/list/QC_RETURN', { timeout: 60000 })
await page.waitForTimeout(5000)
console.log(JSON.stringify(await dump('① 打开暂收退料单'), null, 2))

// ② 把 store 改成"报障现场"的损坏状态
const corrupted = await page.evaluate(() => {
  const app = document.querySelector('#app')?.__vue_app__
  const pinia = app?.config?.globalProperties?.$pinia
  if (!pinia) return { ok: false, reason: 'no pinia' }
  const s = pinia.state.value.tabs
  s.tabs = [{ title: '暂收退料单', path: '/panelx/list/QC_RETURN', query: {}, affix: false }]
  s.active = '/panelx/list/QC_RETURN'
  return { ok: true, tabs: s.tabs.map((t) => t.title + '|' + t.affix), active: s.active }
})
console.log('损坏状态 =', JSON.stringify(corrupted))
await page.waitForTimeout(600)
console.log(JSON.stringify(await dump('② 损坏后(桌面还没进)'), null, 2))

// ③ 先切到另一个面板、再回桌面(生产上当前 hash 可能已经是 /dashboard,
//    直接赋同值不会触发路由 watcher;两步走才等价于「从面板点我的桌面」)
await page.evaluate(() => { location.hash = '#/panelx/list/QC_INSP' })
await page.waitForTimeout(3500)
await page.evaluate(() => { location.hash = '#/dashboard' })
await page.waitForTimeout(3000)
const after = await dump('③ 进桌面后')
console.log(JSON.stringify(after, null, 2))
const ok = after.tabs.some((t) => t.title === '我的桌面' && t.active && !t.closable)
console.log('判定 =', ok ? 'PASS 首页页签已补回且是 active、不可关闭' : 'FAIL')
await shot('round-40-after-fix')

await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
