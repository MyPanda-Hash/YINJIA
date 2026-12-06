// 找「标签盒高度」的正确写法:既要含边框/内边距不超出一页,又要真正撑满一页。
// 候选:
//   A) height:120mm + border-box  (含边框/内边距在 120mm 内)  —— 关键是不能出现"盒高 120mm 再叠边框"
//   B) height:100%                —— 需要父级有确定高度,实测被压扁
//   C) min-height:120mm + height:120mm 且 border-box
// 同时看每张标签之间是否有空页。
const task = await taskSpace('semi-label-blank-page-20261208')
const page = task.page('p1')
await page.goto('about:blank')
await page.waitForTimeout(300)

const PAGE_H_MM = 120
const PAGE_W_MM = 100

function htmlOf(mode, n) {
  const w = PAGE_W_MM, h = PAGE_H_MM
  const base = '<style>'
    + `@page{size:${w}mm ${h}mm;margin:0}`
    + '*{box-sizing:border-box}'
    + 'html,body{margin:0;padding:0}'
    + 'body{font-family:"Microsoft YaHei",Arial,sans-serif;color:#000}'
  const rowsCss = '.row{display:flex;align-items:flex-end;gap:1.5mm;font-size:3.6mm;line-height:1.15}'
    + '.row .k{flex:none;width:22mm;white-space:pre}'
    + '.row .v{flex:1;min-width:0;padding:0 1mm 0.6mm;border-bottom:0.3mm solid #000;font-weight:600}'
    + '.qr{position:absolute;right:8mm;bottom:8mm;width:24mm;height:24mm;border:0.3mm dashed #999}'
  let lblCss = ''
  if (mode === 'A') {
    // 盒高写死纸高 + border-box(边框/内边距算在纸高里) ⇒ 不会超出一页
    lblCss = `.lbl{position:relative;width:${w}mm;height:${h}mm;border:0.35mm solid #000;`
      + 'padding:9mm 8mm 6mm;overflow:hidden;break-inside:avoid;page-break-inside:avoid;'
      + 'display:flex;flex-direction:column}'
      + '.lbl:not(:last-child){break-after:page;page-break-after:always}'
  } else if (mode === 'B') {
    lblCss = `.lbl{position:relative;width:100%;height:100%;border:0.35mm solid #000;`
      + 'padding:9mm 8mm 6mm;overflow:hidden;break-inside:avoid;page-break-inside:avoid;'
      + 'display:flex;flex-direction:column}'
      + '.lbl:not(:last-child){break-after:page;page-break-after:always}'
  } else if (mode === 'C') {
    lblCss = `.lbl{position:relative;width:${w}mm;height:${h}mm;max-height:${h}mm;border:0.35mm solid #000;`
      + 'padding:9mm 8mm 6mm;overflow:hidden;break-inside:avoid;page-break-inside:avoid;'
      + 'display:flex;flex-direction:column}'
      + '.lbl:not(:last-child){break-after:page;page-break-after:always}'
  } else {
    // OLD = 现场报障的写法(盒高 120mm 且**不是** border-box 时边框会叠加)
    lblCss = `.lbl{position:relative;width:${w}mm;height:${h}mm;border:0.35mm solid #000;`
      + 'padding:9mm 8mm 6mm;page-break-after:always;break-after:page;overflow:hidden;'
      + 'display:flex;flex-direction:column}'
      + '.lbl:last-child{page-break-after:auto;break-after:auto}'
  }
  let body = ''
  for (let i = 1; i <= n; i++) {
    const rows = [
      ['混料编号', 'HL-2026-12-' + String(i).padStart(4, '0')],
      ['工 单 号', 'GD-20261208-01#' + i],
      ['物料编码', 'CB-' + String(i).padStart(3, '0')],
      ['物料规格', 'D50×120'],
      ['重　　量', (1.5 * i) + ' kg'],
      ['批　　次', 'PL2026120' + i],
      ['生产日期', '2026-12-08'],
    ].map(([k, v]) => '<div class="row"><span class="k">' + k + ':</span><span class="v">' + v + '</span></div>').join('')
    body += '<div class="lbl"><div class="rows">' + rows + '</div><div class="qr"></div></div>'
  }
  return base + lblCss + rowsCss + '</style>' + body
}

async function probe(mode, n) {
  const html = htmlOf(mode, n)
  await page.evaluate((h) => {
    document.open()
    document.write('<!doctype html><html><head><meta charset="utf-8"></head><body>' + h + '</body></html>')
    document.close()
  }, html)
  await page.waitForTimeout(350)
  const info = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.lbl')]
    const px = (mm) => (mm / 25.4) * 96
    return {
      labels: els.length,
      h0: Math.round(els[0].getBoundingClientRect().height * 10) / 10,
      w0: Math.round(els[0].getBoundingClientRect().width * 10) / 10,
      wantH: Math.round(px(120) * 10) / 10,
      wantW: Math.round(px(100) * 10) / 10,
    }
  })
  const res = await page.cdp('Page.printToPDF', {
    printBackground: true, preferCSSPageSize: true,
    paperWidth: 100 / 25.4, paperHeight: 120 / 25.4,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  })
  const latin = Buffer.from(res.data, 'base64').toString('latin1')
  const pages = (latin.match(/\/Type\s*\/Page[^s]/g) || []).length
  return { mode, n, ...info, pages }
}

const results = []
for (const mode of ['OLD', 'A', 'B', 'C']) {
  for (const n of [1, 3, 6]) results.push(await probe(mode, n))
}

console.log('理想: 标签高 =', results[0].wantH, 'px, 宽 =', results[0].wantW, 'px')
console.log('')
console.log('mode  n  labels  pages  标签高px  标签宽px  判定')
for (const r of results) {
  const fillsPage = Math.abs(r.h0 - r.wantH) < 6
  const noBlank = r.pages === r.labels
  const verdict = (fillsPage && noBlank) ? 'OK' : (!noBlank ? '有空页' : '标签被压扁')
  console.log(
    r.mode.padEnd(5), String(r.n).padEnd(2), String(r.labels).padEnd(7), String(r.pages).padEnd(6),
    String(r.h0).padEnd(9), String(r.w0).padEnd(9), verdict
  )
}

await task.finish({ keep: [] })
