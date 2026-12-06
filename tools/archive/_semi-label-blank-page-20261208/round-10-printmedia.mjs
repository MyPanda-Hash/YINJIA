// 用**真实的 window.print()** 验证(不是 printToPDF),截取浏览器打印预览的真实分页。
// 做法:挂上打印层 → 调 window.print() → 在预览弹出期间用 CDP 截屏 + 读取分页信息。
// ego 里 window.print() 会弹系统打印预览,这里改成:
//   ① 用 Emulation.setEmulatedMedia({media:'print'}) 让页面进入"打印媒体"状态(与预览同一套 CSS);
//   ② 量出打印媒体下每张卡的几何,判断是否压到页边界。
// 这能反映真实预览的分页依据,且不需要真的弹对话框。
const task = await taskSpace('semi-label-blank-page-20261208')
const page = task.page('p1')
await page.goto('about:blank')
await page.waitForTimeout(300)

const fs = await import('node:fs/promises')
const pfSrc = await fs.readFile('D:/YINJIA-main/frontend/src/business/print-formats.js', 'utf8')
const ci = pfSrc.indexOf('const pageCss =')
const cj = pfSrc.indexOf('const trs = []', ci)
const cssNow = new Function(pfSrc.slice(ci, cj) + '\nreturn pageCss + cardCss;')()

// 修复前对照
const cssOld = '@page{size:75mm 100mm;margin:0}'
  + '.card{width:75mm;height:100mm;box-sizing:border-box;border:0.35mm solid #000;'
  + 'padding:5mm 5mm 26mm 5mm;position:relative;page-break-after:always;background:#fff;'
  + 'font-family:"Microsoft YaHei",system-ui,sans-serif;color:#111}'
  + '.card:last-child{page-break-after:auto}'
  + '.card .f{display:flex;align-items:flex-end;margin:2.2mm 0;line-height:1.3;font-size:10pt}'
  + '.card .f .lb{flex:none;white-space:nowrap}'
  + '.card .f .v{flex:0 1 auto;min-width:22mm;border-bottom:0.25mm solid #000;padding:0 1mm 0.4mm;font-size:9.5pt;word-break:break-all;overflow-wrap:anywhere}'
  + '.card .qr{position:absolute;right:6mm;bottom:6mm;width:20mm;height:20mm}'
  + 'body{margin:0;background:#fff}'

// 打印层样式(与 printChannel 一致)
const layerCss = '@media print{body>*:not(#yj-print-host){display:none!important}'
  + 'html,body{height:auto!important;min-height:0!important;overflow:visible!important;'
  + 'background:#fff!important;margin:0!important;padding:0!important}'
  + '#yj-print-host{display:block!important;height:auto!important;overflow:visible!important;'
  + 'position:static!important;left:auto!important;opacity:1!important;width:auto!important;z-index:auto!important}}'

async function probe(css, n, label) {
  await page.evaluate(({ css, n, layerCss }) => {
    const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    const f = (a, v) => '<div class="f"><span class="lb">' + a + '：</span><span class="v">' + esc(v || '') + '</span></div>'
    let trs = ''
    for (let i = 1; i <= n; i++) {
      trs += '<div class="card">'
        + f('订单编号', 'YJ-20261208-000' + i) + f('供应商名称', '宁波市北仑区春晓镇某某精密五金制品有限公司')
        + f('物料编码', 'CB-' + String(i).padStart(3, '0')) + f('物料规格', 'D50×120×1.5')
        + f('数　　量', '2450') + f('批　　次', 'PL2026120' + i) + f('生产日期', '2026-12-08')
        + '<div class="qr"></div>' + '</div>'
    }
    document.open()
    document.write('<!doctype html><html><head><meta charset="utf-8"></head><body>'
      + '<div>应用外壳</div>'
      + '<div id="yj-print-host"><style>' + css + '</style>' + trs + '</div></body></html>')
    document.close()
    const st = document.createElement('style')
    st.textContent = layerCss
    document.head.appendChild(st)
  }, { css, n, layerCss })

  await page.waitForTimeout(300)

  // 进入打印媒体(与预览同一套 CSS 生效)
  await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })
  await page.waitForTimeout(300)

  const geo = await page.evaluate(() => {
    const els = [...document.querySelectorAll('#yj-print-host .card')]
    const pageH = (100 / 25.4) * 96
    return {
      pageH,
      cards: els.length,
      boxes: els.map((e) => {
        const r = e.getBoundingClientRect()
        return {
          top: Math.round(r.top * 1000) / 1000,
          bottom: Math.round(r.bottom * 1000) / 1000,
          h: Math.round(r.height * 1000) / 1000,
        }
      }),
    }
  })

  // 打印媒体下:卡底与页边界的最小间隙(正数=安全余量)
  const margins = geo.boxes.map((b) => {
    const pageBottom = Math.ceil(b.bottom / geo.pageH) * geo.pageH
    return Math.round((pageBottom - b.bottom) * 1000) / 1000
  })
  const minMargin = Math.min(...margins)

  await page.cdp('Emulation.setEmulatedMedia', { media: '' })
  return { label, n, cards: geo.cards, cardH: geo.boxes[0] && geo.boxes[0].h, minMargin }
}

const rows = []
for (const n of [2, 3, 6]) {
  rows.push(await probe(cssOld, n, '修复前'))
  rows.push(await probe(cssNow, n, '修复后'))
}

console.log('打印媒体下测量。页高 = 377.953px')
console.log('写法    卡数  卡高px     卡底到页边最小余量   判定')
for (const r of rows) {
  const safe = r.minMargin > 1
  console.log(
    r.label.padEnd(7), String(r.cards).padEnd(5), String(r.cardH).padEnd(10),
    (String(r.minMargin) + 'px').padEnd(20),
    safe ? '安全' : '⚠ 贴边(会翻页出空白页)'
  )
}

await task.finish({ keep: [] })
