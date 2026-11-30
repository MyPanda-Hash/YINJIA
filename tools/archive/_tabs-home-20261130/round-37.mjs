/**
 * round-37.mjs — 用真实点击复现:菜单开「暂收退料单」→ 点左侧「我的桌面」→ 看页签栏(2026-11-30)
 * round-36 的点击选择器错了(.nav-group 而不是 a/nav-item),这轮按 LeftNav 实际 DOM 点。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'
const BASE = 'http://localhost:5173'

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
  dashVisible: !!(document.body.innerText || '').includes('系统管理员') && !!(document.querySelector('.dash, .dashboard')),
  leftNavActive: [...document.querySelectorAll('.leftnav .nav-group.active, .nav-scroll .nav-group.active')].map((g) => (g.textContent || '').trim()).slice(0, 4),
}), label)

/** 点左侧某个分组(按文字) */
async function clickNavGroup(text) {
  return await page.evaluate((t) => {
    const groups = [...document.querySelectorAll('.nav-scroll .nav-group, .leftnav .nav-group')]
    const hit = groups.find((g) => (g.textContent || '').replace(/\s+/g, ' ').trim().startsWith(t))
    if (hit) hit.click()
    return hit ? (hit.textContent || '').replace(/\s+/g, ' ').trim() : groups.map((g) => (g.textContent || '').trim()).join('/')
  }, text)
}

/** 点悬浮卡里的某项(按文字) */
async function clickCardItem(text) {
  return await page.evaluate((t) => {
    const items = [...document.querySelectorAll('.fly-card .card-item')]
    const hit = items.find((i) => (i.textContent || '').replace(/\s+/g, ' ').trim().includes(t))
    if (hit) hit.click()
    return hit ? (hit.textContent || '').replace(/\s+/g, ' ').trim() : items.map((i) => (i.textContent || '').trim()).join('/')
  }, text)
}

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
await page.waitForTimeout(300)
await page.goto(BASE + '/?mobile=0#/dashboard', { timeout: 60000 })
await page.waitForTimeout(3000)
await loginIfNeeded()
await page.goto(BASE + '/?mobile=0#/dashboard', { timeout: 60000 })
await page.waitForTimeout(4000)
console.log(JSON.stringify(await dump('① 桌面'), null, 2))

// ② 菜单:库存核算 → 暂收退料单
console.log('点分组 =', await clickNavGroup('库存核算'))
await page.waitForTimeout(1200)
console.log('点卡片项 =', await clickCardItem('暂收退料单'))
await page.waitForTimeout(5000)
console.log(JSON.stringify(await dump('② 暂收退料单'), null, 2))
await shot('round-37-on-panel')

// ③ 点左侧「我的桌面」
console.log('点分组 =', await clickNavGroup('我的桌面'))
await page.waitForTimeout(4000)
console.log(JSON.stringify(await dump('③ 回到桌面'), null, 2))
await shot('round-37-back-dashboard')

await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
