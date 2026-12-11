const task = await taskSpace('wo-bom-sheet-20261211')
const page = task.page('p1')
const log = (...a) => console.log(...a)
const fs = await import('node:fs/promises')

// ── 取当前会话令牌(浏览器里登录着,直接读 localStorage)─────────────────
const token = await page.evaluate(() => {
  for (const k of Object.keys(localStorage)) {
    const v = localStorage.getItem(k) || ''
    if (!v.includes('token')) continue
    try {
      const j = JSON.parse(v)
      if (j && j.token) return j.token
    } catch (e) { /* 不是 JSON */ }
  }
  return ''
})
log('token 长度 =', token.length)

const base = 'http://127.0.0.1:8090'
const api = async (path) => {
  const r = await fetch(base + path, { headers: { Authorization: 'Bearer ' + token } })
  const j = await r.json()
  return j.data
}

// ── 用前端同一个纸面模块渲染(与页面出纸同一份代码)──────────────────
const mod = await import('file:///D:/workspace/yinjia/frontend/src/business/woBomSheet.js')

const mix = await api('/api/px/woBomSheet/preview?orderNo=GD-2026-10-0229&lineNo=1&kind=' + encodeURIComponent('混料'))
log('混料接口 明细行数 =', mix['明细'].length, '可打印 =', mix['可打印'])
const mixHtml = mod.sheetHtml(mix['纸面'], mix['明细'])

// 造一张 80 行的长表(验分页:thead 每页重复、不漏行)
const longSheet = {
  ...mix['纸面'],
  抬头: mix['纸面']['抬头'].slice(0, 4),
}
const longRows = []
for (let i = 1; i <= 80; i++) {
  longRows.push({
    行序: String(i),
    物料编号: 'YJ-KG-' + String(1000 + i),
    物料名称: '长名称测试原料' + i + '(用于验证续页不丢行)',
    规格型号: '80*35*184-长规格-' + i,
    单位: 'kg',
    添加比例: (i / 3).toFixed(2) + '%',
    标准用量: '0.0' + (1000 + i),
    应配量: (i * 1.2345).toFixed(4),
  })
}
const longHtml = mod.sheetHtml(longSheet, longRows)
log('长表 HTML 长度 =', longHtml.length)

// ── 新开一页,把纸面塞进去,再用 CDP printToPDF 出 PDF ────────────────
const p2 = await task.newPage()
async function toPdf(html, outPath) {
  await p2.goto('about:blank', { timeout: 30000 })
  await p2.evaluate((h) => {
    document.open()
    document.write('<!doctype html><html><head><meta charset="utf-8"></head><body>' + h + '</body></html>')
    document.close()
  }, html)
  await p2.waitForTimeout(800)
  const res = await p2.cdp('Page.printToPDF', {
    printBackground: true,
    preferCSSPageSize: true,
    paperWidth: 8.27,
    paperHeight: 11.69,
  })
  const buf = Buffer.from(res.data, 'base64')
  await fs.writeFile(outPath, buf)
  const text = buf.toString('latin1')
  const pages = (text.match(/\/Type\s*\/Page[^s]/g) || []).length
  return { bytes: buf.length, pages }
}

const one = await toPdf(mixHtml, 'C:/Users/vigna/ego/wo-bom-sheet-20261211/mix-sheet.pdf')
log('混料物料表 PDF:', JSON.stringify(one))
const two = await toPdf(longHtml, 'C:/Users/vigna/ego/wo-bom-sheet-20261211/long-80rows.pdf')
log('80 行长表 PDF:', JSON.stringify(two))

// 顺手把两页拼一张图看看(第 1 页 / 第 2 页都在手边才有意义)
await p2.goto('about:blank', { timeout: 30000 })
await p2.evaluate((h) => {
  document.open()
  document.write('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#fff">' + h + '</body></html>')
  document.close()
}, longHtml)
await p2.waitForTimeout(600)
await p2.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/long-80rows-screen.png', fullPage: true })

await p2.close()
task.finish({ keep: [] })
