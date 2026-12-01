/**
 * round-02.mjs — 手机端首页/抽屉在**真机宽度(390×844)**下的实测(2026-12-02)
 *
 * round-01 证明了落地上页 = /m、图标齐全;但 ego 窗口是桌面宽度 ⇒ 汉堡按钮 display:none,
 * 抽屉点不开。本轮用 CDP 设备模拟把视口压到 390×844(手机竖屏),再验:
 *   ① 首页:分组小标题 + 图标块(每块有 icon),一屏能看见常用那几张;
 *   ② 抽屉:第一屏直接平铺全部手机扫码面板(带图标),没有「单据查询/新增单据」,
 *      别的模块(研发/采购/品质/系统管理/数据建模)一个都不出现;
 *   ③ 点一块 → 进对应面板(生产领料);
 *   ④ 敲 #/dashboard → 被打回 #/m;
 *   ⑤ 电脑端(?mobile=0)不受影响:我的桌面 + 完整左栏。
 */
const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/pick-main-material-20261104'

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
  await page.waitForTimeout(600)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4000)
  return true
}

/** 手机竖屏 390×844(dpr 2) —— 与现场安卓机同档 */
async function phoneViewport(on) {
  if (on) {
    await page.cdp('Emulation.setDeviceMetricsOverride', {
      width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
    })
  } else {
    await page.cdp('Emulation.clearDeviceMetricsOverride')
  }
  await page.waitForTimeout(600)
}

// ── 手机端 + 手机视口 ────────────────────────────────────────────────
await page.goto('http://localhost:5173/?mobile=1#/m', { timeout: 40000 })
await page.waitForTimeout(2500)
await loginIfNeeded()
await phoneViewport(true)
await page.goto('http://localhost:5173/?mobile=1#/m', { timeout: 40000 })
await page.waitForTimeout(2500)

const home = await page.evaluate(() => ({
  hash: location.hash,
  hamburgerVisible: (() => {
    const h = document.querySelector('.topbar .hamburger')
    if (!h) return false
    const r = h.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  })(),
  tileBox: (() => {
    const t = document.querySelector('.mh-tile')
    if (!t) return null
    const r = t.getBoundingClientRect()
    return { w: Math.round(r.width), h: Math.round(r.height) }
  })(),
  tiles: [...document.querySelectorAll('.mh-tile')].map((t) => ({
    label: (t.querySelector('.mh-tile-label')?.textContent || '').trim(),
    icon: (t.querySelector('.mh-tile-ico svg use')?.getAttribute('href') || '').trim(),
  })),
  noIcon: [...document.querySelectorAll('.mh-tile')].filter((t) => !t.querySelector('.mh-tile-ico svg')).length,
  horizontalScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
}))
console.log('=== 手机视口首页(390×844)===')
console.log(JSON.stringify(home, null, 2))
await shot('round-02-phone-home')

// ── 抽屉 ────────────────────────────────────────────────────────────
await page.click('.topbar .hamburger')
await page.waitForTimeout(900)
const drawer = await page.evaluate(() => ({
  title: (document.querySelector('.mn-title')?.textContent || '').trim(),
  hasQuickActions: !!document.querySelector('.mn-quick'),
  sections: [...document.querySelectorAll('.mn-sec')].map((s) => ({
    title: (s.querySelector('.mn-sec-head')?.textContent || '').trim(),
    items: [...s.querySelectorAll('.mn-item')].map((i) => ({
      label: (i.querySelector('.mn-label')?.textContent || '').trim(),
      hasIcon: !!i.querySelector('.mn-ic svg'),
      height: Math.round(i.getBoundingClientRect().height),
    })),
  })),
  leakedModules: ['研发管理', '生产计划', '智能供应链', '品质管理', '系统管理平台', '数据建模', '设备维护']
    .filter((t) => (document.querySelector('.mobile-nav')?.innerText || '').includes(t)),
}))
console.log('=== 手机端抽屉(只留手机扫码)===')
console.log(JSON.stringify(drawer, null, 2))
await shot('round-02-phone-drawer')

// ── 点「生产领料」那一块(抽屉里)→ 进面板 ───────────────────────────
await page.evaluate(() => {
  const it = [...document.querySelectorAll('.mobile-nav .mn-item')]
    .find((i) => (i.textContent || '').trim() === '生产领料')
  if (it) it.click()
})
await page.waitForTimeout(4000)
const afterTile = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  pageTitle: (document.querySelector('.mp-title')?.textContent || '').trim(),
  tabTitles: [...document.querySelectorAll('.tabsbar .tab')].map((t) => (t.textContent || '').trim()),
}))
console.log('=== 抽屉点「生产领料」之后 ===')
console.log(JSON.stringify(afterTile, null, 2))
await shot('round-02-phone-pick-list')

// ── 敲 #/dashboard 要被打回 #/m ─────────────────────────────────────
await page.goto('http://localhost:5173/?mobile=1#/dashboard', { timeout: 40000 })
await page.waitForTimeout(3000)
console.log('=== 手机端敲 /dashboard ===')
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash, hasMobileHome: !!document.querySelector('.mh'),
})), null, 2))

// ── 电脑端对照 ──────────────────────────────────────────────────────
await phoneViewport(false)
await page.goto('http://localhost:5173/?mobile=0#/dashboard', { timeout: 40000 })
await page.waitForTimeout(3000)
await loginIfNeeded()
await page.waitForTimeout(2500)
const desk = await page.evaluate(() => ({
  hash: location.hash,
  hasLeftNav: !!document.querySelector('.leftnav'),
  hasMobileHome: !!document.querySelector('.mh'),
  topGroups: [...document.querySelectorAll('.nav-scroll .nav-group')].map((g) => (g.textContent || '').trim()),
}))
console.log('=== 电脑端(?mobile=0)===')
console.log(JSON.stringify(desk, null, 2))
await shot('round-02-desktop-dashboard')

await task.finish({ keep: [] })
