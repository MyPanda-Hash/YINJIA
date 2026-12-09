/**
 * round-01.mjs —— 来料检验单「跳检审核」界面验证(2026-12-09)
 * 目标:
 *   ① 8091(改后 jar / 新前端)打开 QC_INSP,工具栏出现「跳检审核」;
 *   ② 选中草稿 IJ-2026-12-0008(合格数量留空、不合格数量 30/120),点「跳检审核」→ 确认;
 *   ③ 审核成功、状态变已审核,明细「是否全部入库=是 / 不合格率=25%」;
 *   ④ 跳转/定位到该单截图;顺带截「采购入库单」里那行(实收 120、不合格率 25%)。
 */
const task = await taskSpace('qc-skip-audit-20261209')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/qc-skip-audit-20261209'

await page.goto('http://127.0.0.1:8091/#/panelx/list/QC_INSP', { timeout: 60000 })
await page.waitForTimeout(3000)

// 登录页?自动登录(账号 admin / 123456,登录工厂 YJ_TEST = 测试库)
const needLogin = await page.evaluate(() => !!document.querySelector('input[type="password"]'))
if (needLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
  })
  await page.waitForTimeout(500)
  // 登录工厂下拉:选「测试库」(YJ_TEST)
  const picked = await page.evaluate(() => {
    const sel = document.querySelector('.el-select, select')
    if (!sel) return 'no-select'
    return sel.outerHTML.slice(0, 200)
  })
  console.log('factory select: ' + picked)
  await page.evaluate(() => {
    // 打开下拉,点文本含「测试」的项
    const trigger = document.querySelector('.el-select__wrapper, .el-select')
    if (trigger) trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await page.waitForTimeout(800)
  const clicked = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')]
    const t = items.find((el) => (el.textContent || '').includes('测试'))
    if (t) { t.dispatchEvent(new MouseEvent('click', { bubbles: true })); return t.textContent.trim() }
    return 'not-found:' + items.map((i) => i.textContent.trim()).join(',')
  })
  console.log('factory picked: ' + clicked)
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4000)
  await page.goto('http://127.0.0.1:8091/#/panelx/list/QC_INSP', { timeout: 60000 })
  await page.waitForTimeout(4000)
}

// 恢复窗口再截图
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }

// ① 工具栏是否有「跳检审核」
const info = await page.evaluate(() => ({
  hash: location.hash,
  toolbar: [...document.querySelectorAll('.tools .tb-main .act-name')].map((el) => (el.textContent || '').trim()),
  factory: document.querySelector('.doc-chip') ? document.querySelector('.doc-chip').textContent.trim() : '',
}))
console.log('TOOLBAR ' + JSON.stringify(info))
await page.screenshot({ path: `${OUT}/round-01-toolbar.png` })

// ② 选到 IJ-2026-12-0008(左栏列表点行)
const picked = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__row, tr')]
  const target = rows.find((r) => (r.textContent || '').includes('IJ-2026-12-0008'))
  if (!target) return 'row-not-found'
  const cell = target.querySelector('td') || target
  cell.click()
  return 'clicked'
})
console.log('PICK ' + picked)
await page.waitForTimeout(1500)
const cur = await page.evaluate(() => {
  const chip = document.querySelector('.doc-chip')
  return chip ? chip.textContent.replace(/\s+/g, ' ').trim() : ''
})
console.log('CURRENT ' + cur)
await page.screenshot({ path: `${OUT}/round-02-selected.png` })

// ③ 点「跳检审核」→ 弹确认 → 点「确认跳检审核」
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.tools .tb-main')].find((b) => (b.textContent || '').includes('跳检审核'))
  if (!btn) throw new Error('工具栏没有跳检审核')
  btn.click()
})
await page.waitForTimeout(1200)
const dlg = await page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  return box ? box.innerText.replace(/\s+/g, ' ').trim().slice(0, 300) : '(no dialog)'
})
console.log('DIALOG ' + dlg)
await page.screenshot({ path: `${OUT}/round-03-confirm.png` })

await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.el-message-box__btns button')].find((b) => (b.textContent || '').includes('确认跳检审核'))
  if (!btn) throw new Error('确认按钮没找到')
  btn.click()
})
await page.waitForTimeout(5000)

const after = await page.evaluate(() => {
  const chip = document.querySelector('.doc-chip')
  const msg = [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim())
  const cells = [...document.querySelectorAll('.el-table__row td')].map((td) => (td.textContent || '').trim())
  return { doc: chip ? chip.textContent.replace(/\s+/g, ' ').trim() : '', msgs: msg, hasRate: cells.filter((c) => c === '25%'), hasAllIn: cells.filter((c) => c === '是') }
})
console.log('AFTER ' + JSON.stringify(after))
await page.screenshot({ path: `${OUT}/round-04-after.png` })

console.log('DONE')
