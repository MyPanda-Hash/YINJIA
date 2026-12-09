/**
 * round-05.mjs —— 正式实例 8090(新 jar + 新前端)上的最终确认(2026-12-09)。
 * 只做**只读**取证:打开来料检验单 → 工具栏能看到「跳检审核」→ 点开确认弹窗 → **点取消**,
 * 不产生任何写入(确认框出现在"保存/审核"之前,取消即零副作用)。
 */
const task = await taskSpace('qc-skip-audit-20261209')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/qc-skip-audit-20261209'

await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_INSP', { timeout: 60000 })
await page.waitForTimeout(4000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(600)
} catch (e) { console.log('restore skip: ' + e.message) }

const toolbar = await page.evaluate(() => [...document.querySelectorAll('.tools .tb-main .act-name')].map((el) => (el.textContent || '').trim()))
console.log('8090 TOOLBAR ' + JSON.stringify(toolbar))

// 选一张草稿(左栏第一张「草稿」行),只点开弹窗、再取消
const picked = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__row, tr')]
  const draft = rows.find((r) => (r.textContent || '').includes('草稿'))
  if (!draft) return 'no-draft'
  ;(draft.querySelector('td') || draft).click()
  return (draft.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60)
})
console.log('PICKED ' + picked)
await page.waitForTimeout(1500)

// 跳检审核是单动作组;主按钮就是它
const clicked = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.tools .tb-main')].find((b) => (b.textContent || '').includes('跳检审核'))
  if (!btn) return 'btn-not-found'
  btn.click()
  return 'clicked'
})
console.log('CLICK ' + clicked)
await page.waitForTimeout(1200)
const dlg = await page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  return box ? box.innerText.replace(/\s+/g, ' ').trim().slice(0, 240) : '(no dialog)'
})
console.log('DIALOG ' + dlg)
await page.screenshot({ path: `${OUT}/round-10-8090-confirm.png` })

// 取消:不保存、不审核
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.el-message-box__btns button')].find((b) => (b.textContent || '').trim() === '取消')
  if (btn) btn.click()
})
await page.waitForTimeout(800)
console.log('CANCELLED(未写入)')
console.log('DONE')
