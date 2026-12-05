// 最终验证:直接跑**仓库里改动后的真实模块** semiLabel.js,把它产出的 HTML
// 塞进页面用 CDP printToPDF 出纸,数页数 —— 必须 = 标签张数,且每张标签撑满一页。
//
// 这是"读数读值":不手抄 CSS,直接 import 真源码,避免抄漏。
const task = await taskSpace('semi-label-blank-page-20261208')
const page = task.page('p1')
await page.goto('about:blank')
await page.waitForTimeout(300)

// 用 Node 侧 import 真模块(ESM),把产物 HTML 交给浏览器
const mod = await import('file:///D:/YINJIA-main/frontend/src/business/semiLabel.js')

function makeLabels(n) {
  const out = []
  for (let i = 1; i <= n; i++) {
    out.push(mod.buildLabel(
      { 序号: i, 重量: 1.5 * i, 批次号: 'PL2026120' + i, 生产日期: '2026-12-08' },
      { 混料单号: 'HL-2026-12-' + String(i).padStart(4, '0'), 工单号: 'GD-20261208-01',
        工单行号: i, 产品编码: 'CB-' + String(i).padStart(3, '0'), 产品名称: '半成品',
        规格型号: 'D50×120', 计量单位: 'kg' },
      { qrImage: '', at: '2026-12-08 10:00' }
    ))
  }
  return out
}

async function probe(n) {
  const html = mod.semiLabelHtml(makeLabels(n))
  await page.evaluate((h) => {
    document.open()
    document.write('<!doctype html><html><head><meta charset="utf-8"></head><body>' + h + '</body></html>')
    document.close()
  }, html)
  await page.waitForTimeout(350)
  const info = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.lbl')]
    const px = (mm) => (mm / 25.4) * 96
    const r0 = els[0].getBoundingClientRect()
    return {
      labels: els.length,
      h: Math.round(r0.height * 10) / 10,
      w: Math.round(r0.width * 10) / 10,
      wantH: Math.round(px(120) * 10) / 10,
      wantW: Math.round(px(100) * 10) / 10,
      // 每张标签是否都撑满(不是被压扁)
      heights: els.map((e) => Math.round(e.getBoundingClientRect().height * 10) / 10),
    }
  })
  const res = await page.cdp('Page.printToPDF', {
    printBackground: true, preferCSSPageSize: true,
    paperWidth: 100 / 25.4, paperHeight: 120 / 25.4,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  })
  const latin = Buffer.from(res.data, 'base64').toString('latin1')
  const pages = (latin.match(/\/Type\s*\/Page[^s]/g) || []).length
  return { n, pages, ...info }
}

const rows = []
for (const n of [1, 2, 3, 5, 8]) rows.push(await probe(n))

console.log('目标: 标签 %s×%s px (100×120mm)', rows[0].wantW, rows[0].wantH)
console.log('')
console.log('标签数  PDF页数  单张高px   全部撑满?  判定')
let allOk = true
for (const r of rows) {
  const full = r.heights.every((h) => Math.abs(h - r.wantH) < 6)
  const ok = r.pages === r.labels && full
  if (!ok) allOk = false
  console.log(
    String(r.labels).padEnd(7), String(r.pages).padEnd(8), String(r.h).padEnd(10),
    (full ? '是' : '否').padEnd(10), ok ? 'PASS' : 'FAIL'
  )
}
console.log('')
console.log(allOk ? '全部通过:页数 = 标签数,没有空页,每张标签撑满一页' : '存在失败项')

await task.finish({ keep: [] })
