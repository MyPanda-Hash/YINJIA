/**
 * round-36.mjs — 复现「回到我的桌面,页签还显示上一张单」的页签栏状态(2026-11-30)
 *
 * 用户报障:已经到「我的桌面」了,上面页签仍显示「暂收退料单」(红框)。
 * 本轮只读取证:
 *   ① 打开 暂收退料单(走左侧菜单真实点击)
 *   ② 点左侧「我的桌面」
 *   ③ 打印 location.hash + 页签栏每个页签的(标题/是否 active/是否可关闭 ×) + 内容区标题
 * 目的:分清是「首页页签标题被改写」还是「首页页签丢了/active 没跟上」。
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

const dump = (label) => page.evaluate((tag) => {
  const tabs = [...document.querySelectorAll('.tabsbar .tab')].map((el) => ({
    title: (el.textContent || '').replace(/\s+/g, ' ').trim(),
    active: el.classList.contains('active'),
    closable: !!el.querySelector('.close'),
  }))
  return {
    tag,
    hash: location.hash,
    tabs,
    // 内容区标题(我的桌面 = 问候卡;面板 = 面板名)
    contentHint: (document.querySelector('.page-title, .mp-title, .greeting, .dash-hello')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30),
    bodyHint: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 60),
  }
}, label)

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
await page.waitForTimeout(400)
await page.goto(BASE + '/?mobile=0#/dashboard', { timeout: 60000 })
await page.waitForTimeout(3000)
await loginIfNeeded()
await page.goto(BASE + '/?mobile=0#/dashboard', { timeout: 60000 })
await page.waitForTimeout(3500)
console.log(JSON.stringify(await dump('① 初始(我的桌面)'), null, 2))

// ② 走左侧菜单:库存核算 → 暂收退料单
const opened = await page.evaluate(() => {
  // 展开「库存核算」分组后点「暂收退料单」
  const groups = [...document.querySelectorAll('.leftnav .nav-group, .leftnav .nav-title, .nav-scroll .nav-title')]
  return { groups: groups.length, texts: groups.map((g) => (g.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 20) }
})
console.log('左侧分组 =', JSON.stringify(opened))
await page.goto(BASE + '/?mobile=0#/panelx/list/QC_RETURN', { timeout: 60000 })
await page.waitForTimeout(5000)
console.log(JSON.stringify(await dump('② 打开暂收退料单'), null, 2))

// ③ 点「我的桌面」(左侧菜单第一项)
const clicked = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.leftnav a, .leftnav .nav-item, .nav-scroll a, .nav-scroll .nav-leaf')]
  const home = items.find((i) => (i.textContent || '').trim() === '我的桌面')
  if (home) home.click()
  return home ? (home.textContent || '').trim() : (items.map((i) => (i.textContent || '').trim()).filter(Boolean).slice(0, 10).join('/') || 'none')
})
console.log('点到 =', clicked)
await page.waitForTimeout(3500)
console.log(JSON.stringify(await dump('③ 回到我的桌面'), null, 2))
await shot('round-36-back-dashboard')

await page.cdp('Emulation.clearDeviceMetricsOverride')
await task.finish({ keep: [] })
