/**
 * round-02.mjs — 界面上核对打印弹窗(5173 源码版):无金额(送货单)不显示「交期要求」列,有金额仍显示(2026-12-16)。
 */
const task = await taskSpace('delivery-duedate-20261216')
const page = task.page('p1')
const dir = 'D:/YINJIA-main/_scratch/ego-delivery-duedate-20261216'
const BASE = 'http://localhost:5173'

async function unmin() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(300)
  } catch (e) { console.log('restore skip: ' + e.message) }
}

async function ensureLogin() {
  const needLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))
  if (!needLogin) return false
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
  await page.waitForTimeout(4000)
  return true
}

/** 主表表头(弹窗里的勾选表:第一张 el-table 的 th 文本) */
async function dialogHeads() {
  return page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => (d.textContent || '').includes('打印'))
    const box = dialogs[dialogs.length - 1]
    if (!box) return { found: false, th: [], fmt: '' }
    const th = [...box.querySelectorAll('.el-table__header-wrapper th .cell')].map((el) => (el.textContent || '').trim())
    const fmtText = (box.textContent || '').match(/打印版式[:：]\s*(有金额|无金额)/)
    return { found: true, th, fmt: fmtText ? fmtText[1] : '', title: (box.querySelector('.el-dialog__title')?.textContent || '').trim() }
  })
}

await page.goto(`${BASE}/`, { timeout: 40000 })
await page.waitForTimeout(3500)
console.log('login used:', await ensureLogin())
await page.goto(`${BASE}/#/panelx/list/PU_ORDER`, { timeout: 40000 })
await page.waitForTimeout(4500)
console.log('hash:', await page.evaluate(() => location.hash))

// ① 打开「打印订单无金额」(工具栏下拉)
const opened = await page.evaluate(() => {
  const byText = (t) => [...document.querySelectorAll('span,div,button,li')]
    .filter((el) => (el.textContent || '').trim() === t)
  const chip = byText('打印采购订单')[0] || byText('打印')[0]
  if (!chip) return 'no-chip'
  chip.click()
  return 'clicked'
})
console.log('toolbar click:', opened)
await page.waitForTimeout(800)
const picked = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.ctx-item,.el-dropdown-menu__item,.tb-menu div')]
    .filter((el) => (el.textContent || '').trim() === '打印订单无金额')
  if (!items.length) {
    return { ok: false, have: [...document.querySelectorAll('.ctx-item,.el-dropdown-menu__item,.tb-menu div')].map((e) => (e.textContent || '').trim()).slice(0, 20) }
  }
  items[0].click()
  return { ok: true }
})
console.log('pick 打印订单无金额:', JSON.stringify(picked))
await page.waitForTimeout(3500)

let info = await dialogHeads()
console.log('无金额弹窗:', JSON.stringify(info))
await unmin()
await page.screenshot({ path: `${dir}/shot-dialog-noamount.png` })

// ② 切到「有金额」(弹窗右上角 打印版式 单选),表头应多出 交期要求
const switched = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('.el-dialog')].filter((d) => (d.textContent || '').includes('打印'))
  const box = dialogs[dialogs.length - 1]
  if (!box) return 'no-dialog'
  const labels = [...box.querySelectorAll('.el-radio-button, .el-radio')].filter((el) => (el.textContent || '').includes('有金额'))
  if (!labels.length) return 'no-radio'
  labels[0].click()
  return 'clicked'
})
console.log('switch to 有金额:', switched)
await page.waitForTimeout(1200)
const infoAmount = await dialogHeads()
console.log('有金额弹窗:', JSON.stringify(infoAmount))
await unmin()
await page.screenshot({ path: `${dir}/shot-dialog-amount.png` })

console.log('RESULT', JSON.stringify({
  noAmountHasDueDate: info.th.includes('交期要求'),
  amountHasDueDate: infoAmount.th.includes('交期要求'),
}, null, 2))
task.finish({ keep: [] })
