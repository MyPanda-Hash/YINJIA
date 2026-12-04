// round-09: 用新开的页(cdp 截图)复核 + keep-alive 刷新
const fs = await import('node:fs')
const task = await taskSpace('mix-record-20261202')
let page = task.page('p1')
console.log('p1 goto type: ' + typeof page.goto)

await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4500)
console.log('hash: ' + await page.evaluate(() => location.hash))

const snap = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.mr-table .el-table__body tbody tr')]
  const heads = []
  rows.forEach((tr, i) => {
    const first = tr.querySelector('td')
    const span = first && first.getAttribute('rowspan')
    if (span) heads.push({ row: i, span: Number(span), docNo: (first.innerText || '').trim() })
  })
  return {
    rowCount: rows.length,
    groups: heads,
    total: (document.querySelector('.mr-total') || {}).innerText.trim(),
    footer: (document.querySelector('.mr-footer') || {}).innerText.replace(/\s+/g, ' ').trim(),
    tags: [...document.querySelectorAll('.mr-table .el-tag')].map((t) => (t.innerText || '').trim()),
    actualQty: [...document.querySelectorAll('.mr-table .mr-actual')].map((e) => (e.innerText || '').trim()),
    draftRows: document.querySelectorAll('.mr-table .mr-draft-row').length,
    empty: (document.querySelector('.mr-table .el-table__empty-text') || {}).innerText || '',
  }
})
console.log(JSON.stringify(snap, null, 2))

let ok = false
try {
  const shot = await page.cdp('Page.captureScreenshot', { format: 'png', fromSurface: true })
  fs.writeFileSync('C:/Users/Lenovo/ego/mix-record-20261202/round-09-screen.png', Buffer.from(shot.data, 'base64'))
  ok = true
  console.log('screenshot(cdp) ok')
} catch (e) {
  console.log('cdp screenshot failed: ' + e.message.split('\n')[0])
  try {
    await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-20261202/round-09-screen.png' })
    ok = true
    console.log('screenshot(page) ok')
  } catch (e2) { console.log('page screenshot failed: ' + e2.message.split('\n')[0]) }
}
console.log('shot ok: ' + ok)
await task.finish({ keep: [] })
