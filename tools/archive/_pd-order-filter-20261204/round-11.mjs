// 第 11 轮:点 ▼(tb-caret)展开「生单」下拉,再点「合单生单」
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 });
await page.reload({ timeout: 60000 });
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 45000 });
await page.waitForTimeout(5000);

const open = await page.evaluate(() => {
  const grp = [...document.querySelectorAll('.tb-group')].find((g) => (g.innerText || '').trim().startsWith('生单'))
  if (!grp) return 'no-group'
  const caret = grp.querySelector('.tb-caret')
  if (caret) caret.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  else grp.querySelector('.tb-main')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  return caret ? 'clicked-caret' : 'clicked-main'
})
console.log('展开:', open)
await page.waitForTimeout(900)

const menu = await page.evaluate(() => {
  const grp = [...document.querySelectorAll('.tb-group')].find((g) => (g.innerText || '').trim().startsWith('生单'))
  return { html: (grp?.outerHTML || '').slice(0, 1200) }
})
console.log('组内 DOM:', menu.html)

const hit = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.tb-menu *, .tb-drop *, li, .el-dropdown-menu__item')]
    .filter((e) => e.children.length === 0 && (e.textContent || '').trim() === '合单生单'
      && e.getBoundingClientRect().height > 0)
  if (!items.length) return false
  items[0].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  return true
})
console.log('点合单生单:', hit)
await page.waitForTimeout(2000)
console.log('弹窗:', await page.evaluate(() => !!document.querySelector('.mpd')))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/merge-open.png' })
