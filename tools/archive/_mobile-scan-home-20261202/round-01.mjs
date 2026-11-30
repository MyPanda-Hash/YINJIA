/**
 * round-01.mjs — 手机端「只留手机扫码 + 进入即首页」实测(2026-12-02)
 *
 * 用户口径:「手机端的前端只保留手机扫码模块的界面,并且进入界面就是这个界面,
 *   并且每个面版的导航加入图标,方便工人操作。」
 *
 * 本轮验证:
 *   ① 带 ?mobile=1 打开 → 登录 → **落地页必须就是 /m(手机扫码首页)**,不是我的桌面;
 *   ② 首页按「分组 → 面板图标块」平铺,每块有图标(数 icon 元素);
 *   ③ 抽屉(汉堡)里只列手机扫码面板,别的模块一个都不出现;
 *   ④ 敲 /#/dashboard 会被送回 /m;
 *   ⑤ 电脑端(?mobile=0)仍是我的桌面 + 完整导航,一个字节没变。
 */
const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')

const OUT = 'C:/Users/Lenovo/ego/pick-main-material-20261104'

/** 截图前把窗口恢复正常(最小化时截图会报错) */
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

/** 登录(页面停在登录页时调) */
async function loginIfNeeded() {
  const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
  if (!atLogin) return false
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
    const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (acc) setVal(acc, 'admin')
    if (pwd) setVal(pwd, '123456')
  })
  await page.waitForTimeout(600)
  // 工厂下拉:默认已选中就不动;没选中才点第一个
  const needFactory = await page.evaluate(() => (document.body.innerText || '').includes('请选择登录工厂'))
  if (needFactory) {
    await page.click('.el-select')
    await page.waitForTimeout(600)
    await page.click('.el-select-dropdown__item')
    await page.waitForTimeout(400)
  }
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4000)
  return true
}

// ── ① 手机端:?mobile=1 打开 → 登录 → 落地页 ─────────────────────────────
await page.goto('http://localhost:5173/?mobile=1#/login', { timeout: 40000 })
await page.waitForTimeout(3000)
console.log('at login page =', await page.evaluate(() => location.hash))
await loginIfNeeded()
await page.waitForTimeout(2500)

const home = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  sections: [...document.querySelectorAll('.mh-sec')].map((s) => ({
    title: (s.querySelector('.mh-sec-title')?.textContent || '').trim(),
    count: s.querySelectorAll('.mh-tile').length,
    tiles: [...s.querySelectorAll('.mh-tile')].map((t) => ({
      label: (t.querySelector('.mh-tile-label')?.textContent || '').trim(),
      hasIcon: !!t.querySelector('.mh-tile-ico svg'),
    })),
  })),
  tilesWithoutIcon: [...document.querySelectorAll('.mh-tile')].filter((t) => !t.querySelector('.mh-tile-ico svg')).length,
  tabTitles: [...document.querySelectorAll('.tabsbar .tab')].map((t) => (t.textContent || '').trim()),
}))
console.log('=== 手机端首页 ===')
console.log(JSON.stringify(home, null, 2))
await shot('round-01-mobile-home')

// ── ③ 抽屉里只列手机扫码 ───────────────────────────────────────────────
await page.click('.topbar .hamburger')
await page.waitForTimeout(900)
const drawer = await page.evaluate(() => ({
  title: (document.querySelector('.mn-title')?.textContent || '').trim(),
  hasQuick: !!document.querySelector('.mn-quick'),
  sections: [...document.querySelectorAll('.mn-sec')].map((s) => ({
    title: (s.querySelector('.mn-sec-head')?.textContent || '').trim(),
    items: [...s.querySelectorAll('.mn-item')].map((i) => ({
      label: (i.querySelector('.mn-label')?.textContent || '').trim(),
      hasIcon: !!i.querySelector('.mn-ic svg'),
    })),
  })),
  // 别的模块的名字一个都不该出现
  leaked: ['研发管理', '生产计划', '智能供应链', '品质管理', '系统管理平台', '数据建模']
    .filter((t) => (document.querySelector('.mobile-nav')?.innerText || '').includes(t)),
}))
console.log('=== 手机端抽屉 ===')
console.log(JSON.stringify(drawer, null, 2))
await shot('round-01-mobile-drawer')

// ── ④ 点一块进面板,再从页签回首页;敲 /dashboard 要被打回 /m ─────────────
await page.click('.mobile-nav .mn-sec .mn-item')
await page.waitForTimeout(3500)
const afterTile = await page.evaluate(() => ({ hash: location.hash, title: document.title }))
console.log('=== 点图标块之后 ===')
console.log(JSON.stringify(afterTile, null, 2))
await shot('round-01-after-tile')

await page.goto('http://localhost:5173/?mobile=1#/dashboard', { timeout: 40000 })
await page.waitForTimeout(3000)
const dash = await page.evaluate(() => ({ hash: location.hash, hasMh: !!document.querySelector('.mh') }))
console.log('=== 手机端敲 /dashboard ===')
console.log(JSON.stringify(dash, null, 2))

// ── ⑤ 电脑端对照:?mobile=0 仍是我的桌面 + 完整导航 ──────────────────────
await page.goto('http://localhost:5173/?mobile=0#/logout', { timeout: 40000 })
await page.waitForTimeout(1500)
await page.goto('http://localhost:5173/?mobile=0#/dashboard', { timeout: 40000 })
await page.waitForTimeout(3000)
await loginIfNeeded()
await page.waitForTimeout(2500)
const desk = await page.evaluate(() => ({
  hash: location.hash,
  hasLeftNav: !!document.querySelector('.leftnav'),
  topGroups: [...document.querySelectorAll('.nav-scroll .nav-group')].map((g) => (g.textContent || '').trim()),
  hasMobileHome: !!document.querySelector('.mh'),
}))
console.log('=== 电脑端(?mobile=0)===')
console.log(JSON.stringify(desk, null, 2))
await shot('round-01-desktop-dashboard')

await task.finish({ keep: [] })
