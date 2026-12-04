/**
 * 2026-12-04 验证「制程记录查询」新增的 正面照片 / 反面照片 两列(线上 8090 · 测试库)。
 *
 * 数据在测试账套(ZL-2026-12-0002 / 主批次 261204),所以要先切「登录工厂 = 测试库」。
 * 已有正式库会话时:点右上角用户区 → 退出 → 回登录页重新选工厂登录。
 */
const task = await taskSpace('selfmade-query-photos-20261204')
const page = task.page('p1')
const wait = (ms) => page.waitForTimeout(ms)
const BASE = 'http://36.140.66.163:8090'

async function shot(name) {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await wait(400)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path: `C:/Users/Lenovo/ego/selfmade-query-photos-20261204/${name}` })
}

const loginFormVisible = () => page.evaluate(() => [...document.querySelectorAll('input')]
  .some((i) => (i.placeholder || '').includes('账号')))

async function logoutIfNeeded() {
  if (await loginFormVisible()) return
  // 点右上角用户区(含「系统管理员」/账号名),再点退出
  await page.evaluate(() => {
    const el = [...document.querySelectorAll('header *, .top *, .el-dropdown, .user, [class*="user"], [class*="avatar"]')]
      .find((n) => (n.innerText || '').trim() === '系统管理员' || (n.className || '').toString().includes('avatar'))
    if (el) el.click()
  })
  await wait(1500)
  await page.evaluate(() => {
    const el = [...document.querySelectorAll('li, a, span, div')]
      .find((n) => /退出|注销/.test((n.innerText || '').trim()) && (n.innerText || '').trim().length <= 8)
    if (el) el.click()
  })
  await wait(2500)
}

async function loginTestFactory() {
  // 选登录工厂 = 测试库
  await page.evaluate(() => {
    const sel = [...document.querySelectorAll('.el-select, .el-input, div')]
      .find((n) => /登录工厂|工厂/.test(n.innerText || '') && n.querySelector('input'))
    const input = sel && sel.querySelector('input')
    if (input) input.click()
  })
  await wait(1200)
  await page.evaluate(() => {
    const opt = [...document.querySelectorAll('.el-select-dropdown__item, li, .option')]
      .find((n) => /测试库/.test(n.innerText || ''))
    if (opt) opt.click()
  })
  await wait(800)
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await wait(9000)
}

await page.goto(`${BASE}/#/login`, { timeout: 60000 })
await wait(6000)
console.log('AT_LOGIN ' + JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  hasAccountInput: [...document.querySelectorAll('input')].some((i) => (i.placeholder || '').includes('账号')),
}))))

await logoutIfNeeded()
if (!(await loginFormVisible())) {
  await page.goto(`${BASE}/#/login`, { timeout: 60000 })
  await wait(4000)
}
await loginTestFactory()

const afterLogin = await page.evaluate(() => ({
  hash: location.hash,
  who: (document.body.innerText.match(/YINJIA-MES[·\s]*\S*库?/) || [''])[0],
  needLogin: [...document.querySelectorAll('input')].some((i) => (i.placeholder || '').includes('账号')),
}))
console.log('AFTER_LOGIN ' + JSON.stringify(afterLogin))

// 打开「制程记录查询」,按批次 261204 查
await page.goto(`${BASE}/#/rd/selfmadeQuery`, { timeout: 60000 })
await wait(7000)
const filled = await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const from = ins.find((i) => (i.placeholder || '').includes('起')) || ins.filter((i) => (i.placeholder || '').includes('批次'))[0]
  const to = ins.filter((i) => (i.placeholder || '').includes('批次'))[1] || ins.filter((i) => (i.placeholder || '').includes('止'))[0]
  if (from) setVal(from, '261204')
  if (to) setVal(to, '261204')
  const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '查询')
  if (btn) btn.click()
  return { inputs: ins.map((i) => i.placeholder).filter(Boolean), clicked: !!btn }
})
console.log('FILLED ' + JSON.stringify(filled))
await wait(4000)

const table = await page.evaluate(() => {
  const heads = [...document.querySelectorAll('th')].map((th) => (th.innerText || '').replace(/\s+/g, ' ').trim())
  const rows = [...document.querySelectorAll('.el-table__body tr')].map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => ({
      text: (td.innerText || '').replace(/\s+/g, ' ').trim(),
      imgs: td.querySelectorAll('img').length,
      files: td.querySelectorAll('.el-upload-list__item, [class*="file"]').length,
    })))
  return { heads, rows: rows.slice(0, 5), rowCount: rows.length }
})
console.log('TABLE ' + JSON.stringify(table, null, 2))
await shot('round-11-query-photos.png')
