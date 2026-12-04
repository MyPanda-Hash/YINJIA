// 第 20 轮:勾选框文案验收 ——「过滤已完成单据」默认勾上;取消勾选才看到已全部完成的单
const task = await taskSpace('rail-sort-inspect')
const page = task.page('p1')
const DOC = 'YJ-20261012-07'

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 })
await page.reload({ timeout: 60000 })
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 45000 })
await page.waitForTimeout(5000)

await page.evaluate(() => {
  const grp = [...document.querySelectorAll('.tb-group')].find((g) => (g.innerText || '').trim().startsWith('生单'))
  grp?.querySelector('.tb-caret')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})
await page.waitForTimeout(800)
await page.evaluate(() => {
  const it = [...document.querySelectorAll('.tb-menu .ctx-item')].find((e) => (e.textContent || '').trim() === '合单生单')
  it?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
})
await page.waitForSelector('.mpd', { timeout: 30000 })
await page.waitForTimeout(3000)

const snap = () => page.evaluate((doc) => {
  const dlg = document.querySelector('.mpd')
  const box = [...dlg.querySelectorAll('.el-checkbox')].find((c) => (c.innerText || '').trim() === '过滤已完成单据')
  const body = dlg.innerText || ''
  return {
    boxText: box ? box.innerText.trim() : '(找不到勾选框)',
    boxChecked: box ? box.classList.contains('is-checked') : null,
    targetDocVisible: body.includes(doc),
    doneTagCount: (body.match(/已完成/g) || []).length,
    sum: (dlg.querySelector('.mpd-sum') || {}).innerText?.replace(/\s+/g, ' ').trim() || '',
  }
}, DOC)

console.log('=== A. 默认(应勾着「过滤已完成单据」) ===')
console.log(JSON.stringify(await snap(), null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/merge-default.png' })

await page.evaluate(() => {
  const dlg = document.querySelector('.mpd')
  const box = [...dlg.querySelectorAll('.el-checkbox')].find((c) => (c.innerText || '').trim() === '过滤已完成单据')
  box?.click()
})
await page.waitForTimeout(3200)
console.log('=== B. 取消勾选(= 不过滤) ===')
console.log(JSON.stringify(await snap(), null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/merge-alldone.png' })
