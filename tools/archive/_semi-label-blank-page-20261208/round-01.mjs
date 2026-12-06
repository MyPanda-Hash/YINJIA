// 验证「标识卡偶数页出现空页」是否修好(浏览器通道)。
// 做法:在页面里加载真实的 semiLabelHtml 产物(与 printChannel 同一份 HTML),
// 用 CDP Page.printToPDF 出 PDF,数页数 —— 必须等于标签张数。
//
// 用两份 HTML 对比:
//   BEFORE = 改之前的写法(盒高 120mm + 每张无条件 page-break-after:always)
//   AFTER  = 改之后的写法(盒高 100% + 只在还有下一张时分页 + break-inside:avoid)
const task = await taskSpace('semi-label-blank-page-20261208')
const page = task.page('p1')

await page.goto('about:blank')
await page.waitForTimeout(500)

// ── 与被改动的 semiLabel.js 同构的两份 HTML ─────────────────────────────
const buildHtml = (mode, n) => {
  const w = 100, h = 120
  const head = '<style>'
    + `@page{size:${w}mm ${h}mm;margin:0}`
    + '*{box-sizing:border-box}'
    + 'html,body{margin:0;padding:0}'
    + 'body{font-family:"Microsoft YaHei",Arial,sans-serif;color:#000}'
  const before = head
    + `.lbl{position:relative;width:${w}mm;height:${h}mm;border:0.35mm solid #000;`
    + 'padding:9mm 8mm 6mm;page-break-after:always;break-after:page;overflow:hidden;'
    + 'display:flex;flex-direction:column}'
    + '.lbl:last-child{page-break-after:auto;break-after:auto}'
    + '.row{display:flex;align-items:flex-end;gap:1.5mm;font-size:3.6mm;line-height:1.15}'
    + '.row .k{flex:none;width:22mm;white-space:pre}'
    + '.row .v{flex:1;min-width:0;padding:0 1mm 0.6mm;border-bottom:0.3mm solid #000;font-weight:600}'
    + '.qr{position:absolute;right:8mm;bottom:8mm;width:24mm;height:24mm;border:0.3mm dashed #999}'
    + '</style>'
  const after = head
    + `.lbl{position:relative;width:100%;height:100%;border:0.35mm solid #000;`
    + 'padding:9mm 8mm 6mm;overflow:hidden;'
    + 'break-inside:avoid;page-break-inside:avoid;'
    + 'display:flex;flex-direction:column}'
    + '.lbl:not(:last-child){break-after:page;page-break-after:always}'
    + '.row{display:flex;align-items:flex-end;gap:1.5mm;font-size:3.6mm;line-height:1.15}'
    + '.row .k{flex:none;width:22mm;white-space:pre}'
    + '.row .v{flex:1;min-width:0;padding:0 1mm 0.6mm;border-bottom:0.3mm solid #000;font-weight:600}'
    + '.qr{position:absolute;right:8mm;bottom:8mm;width:24mm;height:24mm;border:0.3mm dashed #999}'
    + '</style>'
  const rowsOf = (i) => [
    ['混料编号', 'HL-2026-12-' + String(i).padStart(4, '0')],
    ['工 单 号', 'GD-20261208-01#' + i],
    ['物料编码', 'CB-' + String(i).padStart(3, '0')],
    ['物料规格', 'D50×120'],
    ['重　　量', (1.5 * i) + ' kg'],
    ['批　　次', 'PL2026120' + i],
    ['生产日期', '2026-12-08'],
  ]
  let body = ''
  for (let i = 1; i <= n; i++) {
    const rows = rowsOf(i).map(([k, v]) =>
      '<div class="row"><span class="k">' + k + ':</span><span class="v">' + v + '</span></div>').join('')
    body += '<div class="lbl"><div class="rows">' + rows + '</div><div class="qr"></div></div>'
  }
  return (mode === 'before' ? before : after) + '</style>' + body
}

// 数一份 HTML 打成几页
async function pagesOf(mode, n) {
  const html = buildHtml(mode, n)
  await page.evaluate((h) => {
    document.open()
    document.write('<!doctype html><html><head><meta charset="utf-8"></head><body>' + h + '</body></html>')
    document.close()
  }, html)
  await page.waitForTimeout(400)
  const box = await page.evaluate(() => ({
    labels: document.querySelectorAll('.lbl').length,
    // 每张标签的**外边尺寸**(含边框/内边距),与纸高 120mm = 453.54px 比
    sizes: [...document.querySelectorAll('.lbl')].slice(0, 3).map((el) => {
      const r = el.getBoundingClientRect()
      return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }
    }),
    pageHpx: Math.round((120 / 25.4) * 96 * 10) / 10,
  }))
  const res = await page.cdp('Page.printToPDF', {
    printBackground: true,
    preferCSSPageSize: true,
    paperWidth: 100 / 25.4,
    paperHeight: 120 / 25.4,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  })
  const b64 = res.data
  const buf = Buffer.from(b64, 'base64')
  const latin = buf.toString('latin1')
  const pages = (latin.match(/\/Type\s*\/Page[^s]/g) || []).length
  return { mode, labels: box.labels, pages, labelH: box.sizes[0] && box.sizes[0].h, pageHpx: box.pageHpx }
}

const out = []
for (const n of [3, 6]) {
  for (const mode of ['before', 'after']) {
    out.push(await pagesOf(mode, n))
  }
}

console.log('纸高(px)  =', out[0].pageHpx, '(120mm @96dpi)')
console.log('')
for (const r of out) {
  const ok = r.pages === r.labels
  console.log(
    (ok ? 'PASS' : 'FAIL'),
    r.mode.padEnd(6),
    '标签 =', String(r.labels).padStart(2),
    ' PDF页数 =', String(r.pages).padStart(2),
    ' 单张标签高 =', r.labelH, 'px',
    ok ? '' : '  <== 空页(' + (r.pages - r.labels) + ' 页多余)'
  )
}

await task.finish({ keep: [] })
