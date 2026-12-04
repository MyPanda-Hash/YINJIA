// 第 12 轮:选单弹窗「不过滤」—— 默认不勾(看不到全部完成的单)→ 勾上(出现)
const task = await taskSpace('rail-sort-inspect');
const page = task.page('p1');
await page.waitForTimeout(2500);

const snap = () => page.evaluate(() => {
  const dlg = document.querySelector('.mpd')
  if (!dlg) return { dlg: false }
  const box = [...dlg.querySelectorAll('.el-checkbox')].find((c) => (c.innerText || '').trim() === '不过滤')
  const docs = [...new Set([...dlg.querySelectorAll('tbody tr')].map((tr) => {
    const tds = [...tr.querySelectorAll('td')]
    return (tds[2]?.innerText || '').trim()
  }).filter(Boolean))]
  return {
    noFilterBox: box ? { checked: box.classList.contains('is-checked') } : null,
    sum: (dlg.querySelector('.mpd-sum') || {}).innerText?.replace(/\s+/g, ' ').trim() || '',
    doneTagCount: (dlg.innerText.match(/已完成/g) || []).length,
    docCount: docs.length,
    firstDocs: docs.slice(0, 6),
  }
})

console.log('=== A. 默认(不过滤 不勾) ===')
console.log(JSON.stringify(await snap(), null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/merge-default.png' })

const ok = await page.evaluate(() => {
  const dlg = document.querySelector('.mpd')
  const box = [...dlg.querySelectorAll('.el-checkbox')].find((c) => (c.innerText || '').trim() === '不过滤')
  if (!box) return false
  box.click()
  return true
})
await page.waitForTimeout(3200)
console.log('=== B. 勾上 不过滤(click=' + ok + ') ===')
console.log(JSON.stringify(await snap(), null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-pd-status-20261204/merge-alldone.png' })
