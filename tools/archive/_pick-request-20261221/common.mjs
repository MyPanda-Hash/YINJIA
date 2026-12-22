import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
export { assert }
export const task = await useTaskSpace('pick-main-material-20261104')
export const page = task.page('p1')
// CDP emulation does not persist across CLI invocations.
await page.cdp('Emulation.setDeviceMetricsOverride', { width:390,height:844,deviceScaleFactor:1.5,mobile:true })
await page.snapshot({scope:'full_page'})
export async function snap(name) {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId:w.windowId, bounds:{ windowState:'normal' } })
  const layout = await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    await Promise.allSettled(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished))
    return {
      errors:window.probe.errors,
      width:innerWidth,
      clipped:[...document.querySelectorAll('.pr-state,.pr-confirm,.pr-actions,.pr-group,.el-dialog')].filter(el=>el.offsetWidth && el.scrollWidth>el.clientWidth+1).map(el=>el.className)
    }
  })
  assert.deepEqual(layout,{ errors:[], width:390, clipped:[] })
  return page.screenshot({ path:fileURLToPath(new URL('./'+name+'.png',import.meta.url)) })
}
export async function readState() {
  return page.evaluate(()=>({
    changes:probe.changes,errors:probe.errors,polls:probe.polls,
    rows:[...document.querySelectorAll('.mp-wo-row')].map(r=>[r.querySelector('.pr-state')?.innerText, !!r.querySelector('.mp-wo-l1 button')]),
    dialog:document.querySelector('.el-dialog')?.innerText
  }))
}
export async function snapshot() {
  const shot = await page.snapshot({ scope:'full_page' })
  console.log(shot.split('\n').filter(l=>!l.includes('container')&&!l.includes('物料编码')).join('\n').slice(-1350))
}
