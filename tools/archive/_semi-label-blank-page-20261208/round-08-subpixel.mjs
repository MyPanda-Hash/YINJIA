// 决定性验证:用浏览器**真实的打印预览渲染**(CDP Page.printToPDF + 逐页光栅化),
// 判断采购订单标识卡的「偶数页空白」是否出自排版本身。
//
// 用户口径:"是预览的时候就看到了偶数页空白" —— 说明与打印机/驱动无关,是浏览器排版分页。
//
// 关键怀疑(之前几轮都没测到的角度):
//   `.card{height:100mm}` 恰好等于纸高 100mm,而**卡之间没有任何间隙**;
//   一旦卡的实际高度因内容/盒模型变成 100mm + 1px(或亚像素),
//   每张卡就会跨页 ⇒ 第2页只有那 1px 的余量 ⇒ **看起来是空白页**。
//   用亚像素精度测:量化每张卡的 top/bottom 与页边界的关系。
const task = await taskSpace('semi-label-blank-page-20261208')
const page = task.page('p1')
await page.goto('about:blank')
await page.waitForTimeout(300)

const fs = await import('node:fs/promises')
const pfSrc = await fs.readFile('D:/YINJIA-main/frontend/src/business/print-formats.js', 'utf8')
const ci = pfSrc.indexOf('const pageCss =')
const cj = pfSrc.indexOf('const trs = []', ci)
const cardCssFull = new Function(pfSrc.slice(ci, cj) + '\nreturn pageCss + cardCss;')()

console.log('--- 采购订单标识卡的 cardCss(源码求值) ---')
console.log(cardCssFull)
console.log('')

async function probe(n) {
  await page.evaluate(({ css, n }) => {
    const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    const f = (label, value) => '<div class="f"><span class="lb">' + label + '：</span>'
      + '<span class="v">' + esc(value || '') + '</span></div>'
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
      + '<div id="yj-print-host"><style>' + css + '</style>' + trs + '</div></body></html>')
    document.close()
  }, { css: cardCssFull, n })

  await page.waitForTimeout(300)
  // 亚像素级测量:每张卡的 top/bottom(含小数),与 100mm=378px 页高比
  const geo = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.card')]
    const pageH = (100 / 25.4) * 96
    return {
      pageH,
      cards: els.length,
      // 精确几何(不取整,亚像素)
      boxes: els.map((e) => {
        const r = e.getBoundingClientRect()
        return { top: Math.round(r.top * 1000) / 1000, bottom: Math.round(r.bottom * 1000) / 1000, h: Math.round(r.height * 1000) / 1000 }
      }),
    }
  })

  const res = await page.cdp('Page.printToPDF', {
    printBackground: true, preferCSSPageSize: true,
    paperWidth: 75 / 25.4, paperHeight: 100 / 25.4,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  })
  const latin = Buffer.from(res.data, 'base64').toString('latin1')
  const pages = (latin.match(/\/Type\s*\/Page[^s]/g) || []).length

  // 每张卡是否**跨页**:卡底 / 页高 是否越过整数边界
  const rows = geo.boxes.map((b, i) => {
    const pageIdxStart = Math.floor(b.top / geo.pageH)
    const pageIdxEnd = Math.floor((b.bottom - 0.001) / geo.pageH)
    const spills = pageIdxEnd > pageIdxStart
    return { i: i + 1, top: b.top, bottom: b.bottom, h: b.h, spans: spills }
  })

  return { n, pages, pageH: geo.pageH, cards: geo.cards, rows }
}

const out = []
for (const n of [1, 2, 3, 4, 6]) out.push(await probe(n))

for (const r of out) {
  console.log(`卡数=${r.cards}  PDF页数=${r.pages}  页高=${r.pageH.toFixed(3)}px  ` +
    (r.pages === r.cards ? 'PASS' : `FAIL(多 ${r.pages - r.cards} 页)`))
  // 打印前 6 张的精确几何
  for (const b of r.rows.slice(0, 6)) {
    console.log(`   卡${b.i}: top=${b.top}  bottom=${b.bottom}  h=${b.h}  ` +
      `页区间=[${Math.floor(b.top / r.pageH)}, ${Math.floor((b.bottom - 0.001) / r.pageH)}]` +
      (b.spans ? '  <== 跨页!' : ''))
  }
  console.log('')
}

await task.finish({ keep: [] })
