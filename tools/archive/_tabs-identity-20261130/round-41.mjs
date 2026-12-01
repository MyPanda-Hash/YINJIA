/**
 * round-41.mjs — 复现「页签名字在 入库 / 暂收单 之间乱跳」(2026-11-30)
 *
 * 用户报障:「打开单据多了以后,会出现名字乱跳的情况,一直在入库和暂收单之间跳动」
 * 截图:页签栏 = 我的桌面 | 送料暂收单 | 送料暂收单 | 采购入库单(两条同名的 送料暂收单)。
 *
 * 做法:
 *   ① 连开 3~4 个单据页签(送料暂收单 / 采购入库单 / 来料检验单 / 采购订单);
 *   ② 在各个页签之间来回点,同时**每 250ms 采样一次页签栏**,记录标题/顺序变化;
 *   ③ 顺便把 pinia 里 tabs 的 (title, path, affix) 打出来,看是不是两条不同 path 同名、
 *      或者标题在某条 path 上被反复改写。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'
const BASE = process.env.RAIL_BASE_41 || 'http://localhost:5173'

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

/** 装一个采样器:每 250ms 记一次页签栏快照,只在变化时留一条 */
const installSampler = () => page.evaluate(() => {
  window.__samples = []
  if (window.__sampTimer) clearInterval(window.__sampTimer)
  let last = ''
  window.__sampTimer = setInterval(() => {
    const tabs = [...document.querySelectorAll('.tabsbar .tab')].map((el) => {
      const title = (el.textContent || '').replace(/\s+/g, ' ').trim()
      const active = el.classList.contains('active')
      return (active ? '*' : '') + title
    })
    const snap = { t: Date.now(), tabs, hash: location.hash }
    const key = tabs.join('|') + '@' + snap.hash
    if (key !== last) { last = key; window.__samples.push(snap) }
  }, 250)
  return true
})

const readSamples = () => page.evaluate(() => {
  if (window.__sampTimer) { clearInterval(window.__sampTimer); window.__sampTimer = null }
  const s = window.__samples || []
  // 时间归一:相对第一条的毫秒
  const t0 = s.length ? s[0].t : 0
  return s.map((x) => ({ at: '+' + (x.t - t0) + 'ms', hash: x.hash, tabs: x.tabs }))
})

const dumpStore = () => page.evaluate(() => {
  const app = document.querySelector('#app')?.__vue_app__
  const pinia = app?.config?.globalProperties?.$pinia
  const s = pinia?.state?.value?.tabs
  return s ? { active: s.active, tabs: s.tabs.map((t) => `${t.title} @ ${t.path}${t.affix ? ' [affix]' : ''}`) } : null
})

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
await page.waitForTimeout(300)
await page.goto(BASE + '/?mobile=0#/dashboard', { timeout: 60000 })
await page.waitForTimeout(3000)
await loginIfNeeded()

// ① 依次打开几个单据(直接用路由 = 与菜单点开等价;PanelxList 自己会注册页签)
for (const code of ['QC_RECV', 'PURCHASE_IN', 'QC_INSP', 'PU_ORDER']) {
  await page.goto(BASE + '/?mobile=0#/panelx/list/' + code, { timeout: 60000 })
  await page.waitForTimeout(3500)
}
console.log('开完 4 个页签 =', JSON.stringify(await dumpStore(), null, 2))

// ② 装采样器,然后在页签之间来回点(模拟用户频繁切换)
await installSampler()
for (let round = 0; round < 3; round++) {
  for (let i = 0; i < 4; i++) {
    await page.evaluate((idx) => {
      const tabs = [...document.querySelectorAll('.tabsbar .tab')]
      const t = tabs[idx]
      if (t) t.click()
    }, i)
    await page.waitForTimeout(900)
  }
}
const samples = await readSamples()
console.log('=== 页签栏变化采样(' + samples.length + ' 条)===')
for (const s of samples) console.log(JSON.stringify(s))
console.log('=== 采样结束后的 store ===')
console.log(JSON.stringify(await dumpStore(), null, 2))
await shot('round-41-tab-samples')

await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
