// round-07.mjs — 重新打开已保存的单据，确认纸面回显（编制/责任人/勾选）
const task = await taskSpace('qc-sign-per-section-20261201')
const page = task.page('p1')

const read = async (code, rx) => {
  await page.goto('http://localhost:5173/#/panelx/list/' + code, { timeout: 30000 })
  await page.waitForTimeout(4200)
  const info = await page.evaluate(() => ({
    docno: (document.body.innerText.match(/[A-Z]{3}-\d{4}-\d{2}-\d{4}/) || [''])[0],
    signItems: [...document.querySelectorAll('.q-signitem')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
    sectionSigns: [...document.querySelectorAll('.q-section .q-sign-input input, .q-section .q-sign-val span')].map((i) => ('value' in i ? i.value : i.innerText.trim())),
    headResp: (() => {
      const pair = [...document.querySelectorAll('.q-pair')].find((p) => (p.querySelector('.q-label') || {}).innerText && p.querySelector('.q-label').innerText.trim() === '责任人')
      const i = pair && (pair.querySelector('input') || pair.querySelector('.q-ro'))
      return i ? ('value' in i ? i.value : i.innerText.trim()) : null
    })(),
    checks: [...document.querySelectorAll('.q-dept .q-checks')].map((c) => [...c.querySelectorAll('.q-check')].map((x) => x.innerText.trim())),
    hasRejectReport: (document.body.innerText || '').includes('不合格报告单号'),
  }))
  console.log(code, JSON.stringify(info, null, 2))
}

await read('QC_BHZ')
await read('QC_JJF')
await read('QC_SCP')
await read('QC_SCY')

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-qc-sign-20261201/round-07.png' })
