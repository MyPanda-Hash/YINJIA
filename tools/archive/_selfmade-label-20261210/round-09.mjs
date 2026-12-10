// round-09: 纸型改 75×100 竖版后复看：出纸 HTML 真渲染（75×100mm）+ 录入页预览 + 查询页弹窗。
const DIR = 'C:/Users/vigna/ego/selfmade-label-20261210'
const task = await taskSpace('selfmade-label-20261210')
const page = task.page('p1')
const { writeFileSync } = await import('node:fs')

// ── ① 出纸 HTML 真渲染：75×100 一张卡 ──
await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(3000)
const html = await page.evaluate(async () => {
  const m = await import('/src/business/selfmadeLabel.js')
  const label = m.selfmadeLabelOf({ 材料名: 'BK1-D/10', 主批次: '261025', 总数量: 12.5 })
  const QR = await import('/node_modules/.vite/deps/qrcode.js').catch(() => null)
  if (QR && QR.default && QR.default.toDataURL) label.二维码图 = await QR.default.toDataURL(label.二维码内容, { margin: 1, width: 240 })
  return m.selfmadeLabelHtml([label])
})
writeFileSync(DIR + '/round-09-label.html', html, 'utf8')
const p2 = await task.newPage()
await p2.goto('about:blank')
await p2.evaluate((h) => { document.open(); document.write(h); document.close() }, html)
await p2.waitForTimeout(700)
const geo = await p2.evaluate(() => {
  const el = document.querySelector('.lbl')
  const qr = document.querySelector('.qr')
  const rows = document.querySelector('.rows')
  return {
    lbl: el.getBoundingClientRect().toJSON(),
    rows: rows.getBoundingClientRect().toJSON(),
    qr: qr.getBoundingClientRect().toJSON(),
    text: el.innerText.replace(/\s+/g, ' ').trim(),
    hasImg: !!el.querySelector('img'),
  }
})
console.log(JSON.stringify(geo, null, 2))
await p2.screenshot({ path: DIR + '/round-09-label-75x100.png' })
await p2.close()

// ── ② 录入页预览（新竖版卡）+ 查询页弹窗 ──
await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(2500)
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const byPh = (kw) => ins.find((i) => (i.placeholder || '').includes(kw))
  setVal(byPh('BK1-D/10'), '八水合氧氯化锆')
  setVal(byPh('261025'), '261025')
  setVal(byPh('25.5'), '12.5')
})
await page.waitForTimeout(1800)
const entryInfo = await page.evaluate(() => {
  let el = document.querySelector('.sme-page')
  while (el) {
    if (el.scrollWidth > el.clientWidth + 4) el.scrollLeft = el.scrollWidth
    el = el.parentElement
  }
  const card = document.querySelector('.sme-card')
  const rows = [...card.querySelectorAll('.sme-card-row')]
  return {
    rows: rows.map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()),
    kTops: rows.map((r) => Math.round(r.querySelector('.k').getBoundingClientRect().top)),
    vTops: rows.map((r) => Math.round(r.querySelector('.v').getBoundingClientRect().top)),
    cardRect: card.getBoundingClientRect().toJSON(),
    qrRight: Math.round(card.querySelector('.sme-card-qr').getBoundingClientRect().right),
    cardRight: Math.round(card.getBoundingClientRect().right),
  }
})
console.log(JSON.stringify(entryInfo, null, 2))
await page.screenshot({ path: DIR + '/round-09-entry.png' })

await page.goto('http://localhost:5173/#/rd/selfmadeQuery', { timeout: 60000 })
await page.waitForTimeout(3500)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.el-table__body button')].find((b) => (b.textContent || '').includes('打印二维码'))
  if (btn) btn.click()
})
await page.waitForTimeout(1200)
await page.screenshot({ path: DIR + '/round-09-dialog.png' })
