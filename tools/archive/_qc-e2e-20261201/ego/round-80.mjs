import { readFileSync } from 'node:fs'
const task = await taskSpace('qc-e2e-local-20261201')
const page = task.page('p1')
const login = JSON.parse(readFileSync('C:/Users/Lenovo/ego/qc-e2e-20261201/login-local.json', 'utf8'))
const BASE = 'http://127.0.0.1:8091'
const shot = async (n) => {
  try { const w = await page.cdp('Browser.getWindowForTarget', {}); if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } }); await page.waitForTimeout(400) } catch (e) { console.log('restore skip') }
  await page.screenshot({ path: `C:/Users/Lenovo/ego/qc-e2e-20261201/${n}.png` })
}
await page.goto(BASE + '/?r=' + Date.now() + '#/panelx/list/QC_INSP?docNo=IJ-2026-11-0036', { timeout: 60000 })
await page.waitForTimeout(9000)
const info = await page.evaluate(() => {
  const t = (document.body.innerText || '').replace(/\s+/g, ' ')
  return { hasTc: t.includes('特采'), around: t.slice(t.indexOf('送检数量'), t.indexOf('送检数量') + 160) }
})
console.log('检验单页 含"特采"=' + info.hasTc + ' | ' + info.around)
await shot('round-80-insp-no-tc')
