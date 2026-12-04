const task = await taskSpace('merge-deploy-apk-20261204')
const page = task.page('p1')
const wait = (ms) => page.waitForTimeout(ms)

await page.goto('http://36.140.66.163:8090/#/qc/flowMonitor', { timeout: 60000 })
await wait(9000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await wait(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const qc = await page.evaluate(() => ({
  hash: location.hash,
  kpi: (document.querySelector('.qcf-kpi, .qcf-stats')?.innerText || '').replace(/\s+/g, ' ').slice(0, 200),
  batchRows: document.querySelectorAll('.qcf-row, .qcf-lane-row, .qcf-card').length,
  qtyChips: [...document.querySelectorAll('.qcf-node-qty')].slice(0, 10).map((el) => (el.innerText || '').trim()),
  qtyTitle: [...document.querySelectorAll('.qcf-node-qty')].slice(0, 3).map((el) => el.getAttribute('title')),
  retSubs: [...document.querySelectorAll('.qcf-l-sub')].slice(0, 8).map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()),
  bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 260),
}))
console.log('QC ' + JSON.stringify(qc, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-deploy-apk-20261204/round-10-prod-qcflow.png' })

// 服务器实际下发的入口 chunk(与部署验收的 assets/index-C5EHd_F3.js 对齐)
const served = await page.evaluate(async () => {
  const html = await (await fetch(location.origin + '/')).text()
  const m = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/)
  const entry = m ? m[0] : ''
  const st = entry ? (await fetch(location.origin + '/' + entry, { method: 'HEAD' })).status : 0
  return { entry, status: st }
})
console.log('SERVED ' + JSON.stringify(served))
