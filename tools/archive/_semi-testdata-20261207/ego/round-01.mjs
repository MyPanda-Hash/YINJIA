// round-01 — 看 A4 半成品标签拼版的渲染(3 张 100×120mm 标签 + 二维码),先确认无误再出纸
const outDir = 'C:/Users/Lenovo/ego/semi-testdata-20261207'
const FILE = 'file:///D:/YINJIA-main/tools/archive/_semi-testdata-20261207/semi-labels-a4.html'
const task = await taskSpace('semi-testdata-20261207')
const page = task.page('p1')

await page.goto(FILE, { timeout: 45000 })
await page.waitForTimeout(1500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) { /* ignore */ }

const info = await page.evaluate(() => {
  const lbls = [...document.querySelectorAll('.lbl')]
  return {
    count: lbls.length,
    imgs: [...document.querySelectorAll('.qr img')].map((i) => ({ w: i.naturalWidth, h: i.naturalHeight })),
    rows: lbls.map((l) => [...l.querySelectorAll('.row')].map((r) => (r.innerText || '').replace(/\s+/g, ' ').trim())),
    box: lbls.map((l) => { const r = l.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) } }),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: outDir + '/r01-a4-labels.png', fullPage: true })
console.log('shot: ' + outDir + '/r01-a4-labels.png')
