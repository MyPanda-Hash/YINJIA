// 第 7 轮:精确点工具栏「生单」下拉,再点其中的「合单生单」
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 60000 });
await page.reload({ timeout: 60000 });
await page.waitForSelector('.doc-select-rail .dsr-grid tbody tr', { timeout: 45000 });
await page.waitForTimeout(5000);

// 找到工具栏里"只有文字 生单"的那个节点并点击(避开账号菜单里的同名文字)
const clicked = await page.evaluate(() => {
  const cands = [...document.querySelectorAll('button, .el-dropdown, span, div')].filter((el) => {
    const t = (el.textContent || '').trim()
    if (t !== '生单') return false
    const r = el.getBoundingClientRect()
    return el.children.length === 0 && r.top < 200 && r.width > 0
  })
  if (!cands.length) return 'not-found'
  cands[0].click()
  return 'clicked:' + cands[0].outerHTML.slice(0, 80)
})
console.log('生单触发:', clicked)
await page.waitForTimeout(1200)

const items = await page.evaluate(() => {
  const poppers = [...document.querySelectorAll('.el-popper, .el-dropdown__popper')]
    .filter((p) => p.getBoundingClientRect().height > 0)
  return poppers.flatMap((p) => [...p.querySelectorAll('.el-dropdown-menu__item')]
    .map((d) => (d.innerText || '').replace(/\s+/g, ' ').trim())).filter(Boolean)
})
console.log('可见下拉项:', JSON.stringify(items))

const hit = await page.evaluate(() => {
  const poppers = [...document.querySelectorAll('.el-popper, .el-dropdown__popper')]
    .filter((p) => p.getBoundingClientRect().height > 0)
  for (const p of poppers) {
    const it = [...p.querySelectorAll('.el-dropdown-menu__item')].find((d) => (d.innerText || '').includes('合单生单'))
    if (it) { it.click(); return true }
  }
  return false
})
console.log('点合单生单:', hit)
await page.waitForTimeout(1500)
const dlgOpen = await page.evaluate(() => !!document.querySelector('.mpd'))
console.log('弹窗打开:', dlgOpen)
if (dlgOpen) {
  await page.waitForTimeout(2500)
  const snap = () => page.evaluate(() => {
    const dlg = document.querySelector('.mpd')
    if (!dlg) return { dlg: false }
    const box = [...dlg.querySelectorAll('.el-checkbox')].find((c) => (c.innerText || '').trim() === '不过滤')
    const docs = [...new Set([...dlg.querySelectorAll('tbody tr')].map((tr) => {
      const tds = [...tr.querySelectorAll('td')]
      return (tds[2]?.innerText || '').trim()
    }).filter(Boolean))]
    return {
      noFilter: box ? { checked: box.classList.contains('is-checked') } : null,
      sum: (dlg.querySelector('.mpd-sum') || {}).innerText?.replace(/\s+/g, ' ').trim() || '',
      doneTagCount: (dlg.innerText.match(/已完成/g) || []).length,
      docCount: docs.length,
      firstDocs: docs.slice(0, 8),
    }
  })
  console.log('=== 默认(不过滤 不勾) ===')
  console.log(JSON.stringify(await snap(), null, 2))
  await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/merge-default.png' })
  const boxClicked = await page.evaluate(() => {
    const dlg = document.querySelector('.mpd')
    const box = [...dlg.querySelectorAll('.el-checkbox')].find((c) => (c.innerText || '').trim() === '不过滤')
    if (!box) return false
    box.click()
    return true
  })
  await page.waitForTimeout(3000)
  console.log('=== 勾上 不过滤(click=' + boxClicked + ') ===')
  console.log(JSON.stringify(await snap(), null, 2))
  await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/merge-alldone.png' })
}
