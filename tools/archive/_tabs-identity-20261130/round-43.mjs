/**
 * round-43.mjs — 抓「谁把别条页签改名了」(2026-11-30)
 *
 * 现场(生产复验)仍有:采购订单那条页签被改成了「来料检验单」。
 * loadCrg 的改名已被 isFrontPage+ownPath 挡住 ⇒ 说明还有别的写入点。
 * 本轮给 pinia 的 tabs store 装上探针:
 *   · 包一层 `open()`:标题/页签集合有任何变化就记一条(带 base64 的调用栈);
 *   · 用 `$subscribe` 记录所有 state 变更(带上变更前后的标题快照)。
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
    await page.waitForTimeout(300)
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
      const list = [...document.querySelectorAll('.el-select__dropdown-item, .el-select-dropdown__item')]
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

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
await page.waitForTimeout(300)
await page.goto(BASE + '/?mobile=0#/dashboard', { timeout: 60000 })
await page.waitForTimeout(3000)
await loginIfNeeded()

// 装探针
const installed = await page.evaluate(() => {
  const app = document.querySelector('#app')?.__vue_app__
  const pinia = app?.config?.globalProperties?.$pinia
  const store = pinia?._s?.get?.('tabs')
  if (!store) return { ok: false }
  window.__tablog = []
  const snap = (s) => s.tabs.map((t) => `${t.title}@${t.path}`).join(' | ')
  const orig = store.open.bind(store)
  store.open = function (menu) {
    const before = snap(this)
    const r = orig(menu)
    const after = snap(this)
    if (before !== after) {
      window.__tablog.push({ kind: 'open', menu: JSON.stringify(menu), before, after, stack: btoa(unescape(encodeURIComponent(new Error().stack || ''))).slice(0, 1200) })
    }
    return r
  }
  store.$subscribe((mutation, state) => {
    const s = snap(state)
    const last = window.__tablog.filter((x) => x.kind === 'state').slice(-1)[0]
    if (last && last.after === s) return
    window.__tablog.push({ kind: 'state', type: mutation.type, before: '', after: s })
  }, { detached: true })
  return { ok: true }
})
console.log('探针 =', JSON.stringify(installed))

for (const code of ['QC_RECV', 'PURCHASE_IN', 'QC_INSP', 'PU_ORDER']) {
  await page.goto(BASE + '/?mobile=0#/panelx/list/' + code, { timeout: 60000 })
  await page.waitForTimeout(3500)
}
console.log('开完后 =', await page.evaluate(() => {
  const pinia = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia
  const s = pinia._s.get('tabs').$state
  return { active: s.active, tabs: s.tabs.map((t) => `${t.title}@${t.path}`) }
}))

// 来回切
for (let round = 0; round < 3; round++) {
  for (let i = 0; i < 4; i++) {
    await page.evaluate((idx) => { document.querySelectorAll('.tabsbar .tab')[idx]?.click() }, i)
    await page.waitForTimeout(900)
  }
}

const log = await page.evaluate(() => window.__tablog || [])
console.log('=== 探针日志(' + log.length + ' 条)===')
for (const e of log.slice(0, 40)) {
  console.log('•', e.kind, e.type || '', '\n   菜单:', e.menu || '-', '\n   前:', e.before || '-', '\n   后:', e.after)
}
console.log('=== 最终 state ===')
console.log(JSON.stringify(await page.evaluate(() => {
  const pinia = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia
  const s = pinia._s.get('tabs').$state
  return { active: s.active, tabs: s.tabs.map((t) => `${t.title}@${t.path}`) }
}), null, 2))
await shot('round-43-probe')
await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
