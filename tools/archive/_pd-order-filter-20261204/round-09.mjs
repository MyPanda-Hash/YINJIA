// 第 9 轮:点 .tb-main(生单)→ 看弹出的菜单结构 → 点「合单生单」→ 验「不过滤」
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 });
await page.reload({ timeout: 60000 });
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 45000 });
await page.waitForTimeout(5000);

const opened = await page.evaluate(() => {
  const main = [...document.querySelectorAll('.tb-main')].find((m) => (m.innerText || '').trim().includes('生单'))
  if (!main) return 'no-tb-main'
  main.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  return 'clicked'
})
console.log('点 .tb-main:', opened)
await page.waitForTimeout(1000)

const menu = await page.evaluate(() => {
  const hit = [...document.querySelectorAll('*')].filter((el) => {
    const t = (el.textContent || '').trim()
    return t === '合单生单' && el.getBoundingClientRect().height > 0
  })
  return hit.map((el) => ({ tag: el.tagName, cls: el.className })).slice(0, 6)
})
console.log('合单生单节点:', JSON.stringify(menu))

const clickedMerge = await page.evaluate(() => {
  const el = [...document.querySelectorAll('*')].find((e) => {
    const t = (e.textContent || '').trim()
    return t === '合单生单' && e.getBoundingClientRect().height > 0 && e.children.length === 0
  })
  if (!el) return false
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  return true
})
console.log('点合单生单:', clickedMerge)
await page.waitForTimeout(2200)
console.log('弹窗:', await page.evaluate(() => !!document.querySelector('.mpd')))
