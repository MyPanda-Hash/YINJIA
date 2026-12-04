// round-13: 截图排障 —— 先取消挂起的导航(Page.stopLoading),再试三种截图方式
const fs = await import('node:fs')
const OUT = 'C:/Users/Lenovo/ego/mix-record-20261202'
const task = await taskSpace('mix-record-20261202')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4000)
console.log('hash: ' + await page.evaluate(() => location.hash))
console.log('rows: ' + await page.evaluate(() => document.querySelectorAll('.mr-table .el-table__body tbody tr').length))

const tryRes = []
async function attempt(name, fn) {
  try { await fn(); tryRes.push(name + ': OK'); }
  catch (e) { tryRes.push(name + ': FAIL ' + e.message.split('\n')[0].slice(0, 120)) }
}

// ① 关键一步:把"已开始未提交"的主框架导航掐掉
await attempt('Page.stopLoading', () => page.cdp('Page.stopLoading', {}))
await page.waitForTimeout(1200)

await attempt('cdp captureScreenshot fromSurface', async () => {
  const s = await page.cdp('Page.captureScreenshot', { format: 'png', fromSurface: true })
  fs.writeFileSync(OUT + '/shot-a.png', Buffer.from(s.data, 'base64'))
})
await attempt('page.screenshot', async () => {
  await page.screenshot({ path: OUT + '/shot-b.png' })
})
await attempt('cdp captureScreenshot no-surface', async () => {
  const s = await page.cdp('Page.captureScreenshot', { format: 'png', fromSurface: false })
  fs.writeFileSync(OUT + '/shot-c.png', Buffer.from(s.data, 'base64'))
})

console.log(tryRes.join('\n'))
for (const f of ['shot-a.png', 'shot-b.png', 'shot-c.png']) {
  try {
    const st = fs.statSync(OUT + '/' + f)
    console.log(f + ' = ' + st.size + ' bytes')
  } catch { console.log(f + ' = 缺') }
}
await task.finish({ keep: [] })
