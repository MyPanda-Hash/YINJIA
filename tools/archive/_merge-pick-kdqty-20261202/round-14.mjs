// round-14:灰斜体「退回显示本系统剩余」的视觉取证(关键字 YJ-20260821:那批单没有金蝶回传执行量)
const task = await taskSpace('merge-pick-kdqty-20261202')
const page = task.page('p1')
await page.evaluate(() => { location.hash = '#/panelx/list/PU_ORDER' })
await page.waitForTimeout(6000)

await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const group = [...document.querySelectorAll('.tb-group')].find((g) => txt(g).startsWith('生单'))
  ;(group?.querySelector('.tb-caret') || group)?.click()
  await sleep(900)
  const mergeEl = [...document.querySelectorAll('body *')].find((el) => txt(el) === '合单生单')
  mergeEl?.click()
  await sleep(3000)
})

await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const input = document.querySelector('.el-dialog input[placeholder*="关键字"]')
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(input, 'YJ-20260821')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  ;[...document.querySelectorAll('.el-dialog button')].find((b) => (b.textContent || '').includes('查询'))?.click()
  await sleep(3500)
})

const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const box = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('选择采购订单'))
  const rows = []
  for (const tr of box.querySelectorAll('.el-table__body tbody tr')) {
    const span = [...tr.querySelectorAll('td span')].find((s) => s.hasAttribute('title'))
    if (!span) continue
    const cs = getComputedStyle(span)
    rows.push({
      kd: (span.textContent || '').trim(),
      cls: span.className,
      title: span.getAttribute('title'),
      fontStyle: cs.fontStyle,
      color: cs.color,
      after: getComputedStyle(span, '::after').content,
    })
  }
  return { sum: txt(box.querySelector('.mpd-sum') || {}), rows }
})
console.log(out.sum)
console.log(JSON.stringify(out.rows.slice(0, 6), null, 2))
const fb = out.rows.filter((r) => r.cls.includes('mpd-kd-fallback'))
console.log('fallback rows=' + fb.length + ' 全部灰斜体? ' + fb.every((r) => r.fontStyle === 'italic' && r.after.includes('*')))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-14-fallback.png' })
console.log('shot saved')
