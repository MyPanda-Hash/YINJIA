// 合单生单弹窗「已退回」列验证(2026-12-08)
// 1) 打开 5173 采购订单面板 → 生单下拉 → 合单生单 → 弹窗
// 2) 截图 + 打印表头与每行「已退回」取值
const task = await taskSpace('merge-pick-returned-col-20261208')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(5000)

// 需要时自动登录
const needLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))
if (needLogin) {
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
  await page.waitForTimeout(6000)
  await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 30000 })
  await page.waitForTimeout(5000)
}

// 找「生单」下拉里的「合单生单」
const clicked = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const out = []
  const btns = [...document.querySelectorAll('button')]
  const gen = btns.find((b) => norm(b.textContent) === '生单')
  if (gen) { gen.click(); out.push('clicked 生单') }
  return out
})
await page.waitForTimeout(1200)

const mergeHit = await page.evaluate(() => {
  const norm = (s) => (s || '').replace(/\s+/g, '')
  const items = [...document.querySelectorAll('.el-dropdown-menu__item, li, a, span')]
    .filter((el) => norm(el.textContent) === '合单生单')
  if (!items.length) return { found: false, sample: [...document.querySelectorAll('.el-dropdown-menu__item')].map((e) => norm(e.textContent)).slice(0, 20) }
  items[0].click()
  return { found: true }
})
await page.waitForTimeout(3000)

const dump = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog, .el-drawer')].filter((d) => d.offsetParent !== null)
  const target = dialogs.find((d) => (d.textContent || '').includes('金蝶未入库')) || dialogs[dialogs.length - 1]
  if (!target) return { dialog: false }
  const heads = [...target.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim())
  const hasReturned = heads.some((h) => h.includes('已退回'))
  const retIdx = heads.findIndex((h) => h.includes('已退回'))
  const rows = [...target.querySelectorAll('tbody tr')].slice(0, 12).map((tr) => {
    const tds = [...tr.querySelectorAll('td')]
    return { 行号: (tds[6]?.textContent || '').trim(), 已退回: retIdx >= 0 ? (tds[retIdx]?.textContent || '').trim() : '(无列)' }
  })
  return { dialog: true, hasReturned, retIdx, heads, rows, width: target.getBoundingClientRect().width }
})
console.log(JSON.stringify(dump, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-returned-col-20261208/round-01.png' })
await task.finish({ keep: [] })
