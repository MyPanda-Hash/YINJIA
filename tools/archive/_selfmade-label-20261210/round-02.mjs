// round-02: 窗口放大 + 填 材料名/主批次/数量/子批次数量 → 截图标识卡预览；再用同一份出纸 HTML 真渲染一张卡。
const DIR = 'C:/Users/vigna/ego/selfmade-label-20261210'
const task = await taskSpace('selfmade-label-20261210')
const page = task.page('p1')
const { appendFileSync, writeFileSync } = await import('node:fs')

// ① 窗口放大（默认窗口 ~800 宽，10 列表格会横向截断，二维码列看不见）
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w && w.windowId) {
  await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal', width: 1680, height: 1020 } })
}
await page.waitForTimeout(800)
await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(3000)

// ② 填表（不保存）：材料名 / 主批次 / 子批次数量
const filled = await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const byPh = (kw) => ins.find((i) => (i.placeholder || '').includes(kw))
  setVal(byPh('BK1-D/10'), 'BK1-D/10')
  setVal(byPh('261025'), '261025')
  setVal(byPh('25.5'), '12.5')
  return { inputs: ins.map((i) => ({ ph: i.placeholder || '', v: i.value })).slice(0, 12) }
})
console.log(JSON.stringify(filled, null, 2))
await page.waitForTimeout(2500)

// ③ 读标识卡预览的 DOM 事实（读数读值：读 v 节点文本，不读整页 innerText）
const card = await page.evaluate(() => {
  const el = document.querySelector('.sme-card')
  if (!el) return { error: 'no .sme-card' }
  return {
    rows: [...el.querySelectorAll('.sme-card-row')].map((r) => ({
      k: (r.querySelector('.k') || {}).textContent || '',
      v: (r.querySelector('.v') || {}).textContent || '',
    })),
    img: !!el.querySelector('img'),
    imgSrcHead: (el.querySelector('img') ? el.querySelector('img').src : '').slice(0, 32),
    qrText: (document.querySelector('.sme-qr-text') || {}).textContent || '',
    rect: el.getBoundingClientRect().toJSON(),
  }
})
console.log(JSON.stringify(card, null, 2))

const cell = page.focus ? null : null
try {
  await page.evaluate(() => document.querySelector('.sme-table').scrollIntoView())
  await page.waitForTimeout(400)
} catch {}
await page.screenshot({ path: DIR + '/round-02-entry-filled.png' })

// ④ 用同一份出纸 HTML 真渲染一张标签（100mm×50mm 卡面），单独页面截图取证
const html = await page.evaluate(async () => {
  const m = await import('/src/business/selfmadeLabel.js')
  const label = m.selfmadeLabelOf({ 材料名: 'BK1-D/10', 主批次: '261025', 总数量: 12.5, 二维码图: '' })
  const QR = await import('/node_modules/.vite/deps/qrcode.js').catch(() => null)
  if (QR && QR.default && QR.default.toDataURL) label.二维码图 = await QR.default.toDataURL(label.二维码内容, { margin: 1, width: 240 })
  return m.selfmadeLabelHtml([label])
})
writeFileSync(DIR + '/round-02-label.html', html, 'utf8')

const p2 = await task.newPage()
await p2.goto('about:blank')
await p2.evaluate((h) => { document.open(); document.write(h); document.close() }, html)
await p2.waitForTimeout(600)
const p2shot = await p2.evaluate(() => {
  const el = document.querySelector('.lbl')
  return el ? { rect: el.getBoundingClientRect().toJSON(), text: el.innerText, hasImg: !!el.querySelector('img') } : { error: 'no .lbl' }
})
console.log(JSON.stringify(p2shot, null, 2))
await p2.screenshot({ path: DIR + '/round-02-label-render.png' })
await p2.close()
