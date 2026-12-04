// round-07: 新开一个页(避开"导航未提交"的截图阻塞)+ keep-alive 回到本页签要自动刷新
const fs = await import('node:fs')
const task = await taskSpace('mix-record-20261202')
const page = task.newPage('p2')
await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4000)
console.log('hash: ' + await page.evaluate(() => location.hash))

const snap = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.mr-table .el-table__body tbody tr')]
  // 每行第一格:组首行有 rowspan,续行第一格是「行号」列
  const heads = []
  rows.forEach((tr, i) => {
    const tds = [...tr.querySelectorAll('td')]
    const first = tds[0]
    const span = first.getAttribute('rowspan')
    if (span) heads.push({ row: i, span: Number(span), docNo: (first.innerText || '').trim() })
  })
  return {
    rowCount: rows.length,
    groups: heads,
    total: (document.querySelector('.mr-total') || {}).innerText.trim(),
    footer: (document.querySelector('.mr-footer') || {}).innerText.replace(/\s+/g, ' ').trim(),
    tags: [...document.querySelectorAll('.mr-table .el-tag')].map((t) => (t.innerText || '').trim()),
    actualCells: [...document.querySelectorAll('.mr-table .mr-actual')].map((e) => (e.innerText || '').trim()),
    draftRows: document.querySelectorAll('.mr-table .mr-draft-row').length,
  }
})
console.log(JSON.stringify(snap, null, 2))

// 截图改用 CDP 直取(ego 的 page.screenshot 在本机偶发"导航未提交"阻塞)
let ok = false
try {
  const shot = await page.cdp('Page.captureScreenshot', { format: 'png', fromSurface: true })
  fs.writeFileSync('C:/Users/Lenovo/ego/mix-record-20261202/round-07-screen.png', Buffer.from(shot.data, 'base64'))
  ok = true
  console.log('screenshot(cdp) ok')
} catch (e) {
  console.log('cdp screenshot failed: ' + e.message.split('\n')[0])
  try {
    await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-20261202/round-07-screen.png' })
    ok = true
    console.log('screenshot(page) ok')
  } catch (e2) { console.log('page screenshot failed: ' + e2.message.split('\n')[0]) }
}
console.log('shot ok: ' + ok)
await task.finish({ keep: [] })
