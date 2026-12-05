// 验证采购订单标识卡空页已修:
//   ① 卡底与页边界之间有了真实余量(不再是 0.003px);
//   ② 关键 —— 模拟**纸张尺寸有偏差**(现场真实纸略小/略大)时,页数是否仍等于卡数。
//      修复前:纸高只要比名义小一点点,卡就会跨页 ⇒ 偶数页空页。
const task = await taskSpace('semi-label-blank-page-20261208')
const page = task.page('p1')
await page.goto('about:blank')
await page.waitForTimeout(300)

const fs = await import('node:fs/promises')
const pfSrc = await fs.readFile('D:/YINJIA-main/frontend/src/business/print-formats.js', 'utf8')
const ci = pfSrc.indexOf('const pageCss =')
const cj = pfSrc.indexOf('const trs = []', ci)
const cssNow = new Function(pfSrc.slice(ci, cj) + '\nreturn pageCss + cardCss;')()

// 修复前的写法(对照)
const cssOld = cssNow
  .replace('height:99.6mm;max-height:99.6mm;', 'height:100mm;')
  .replace('break-inside:avoid;page-break-inside:avoid;', '')
  .replace('.card:not(:last-child){page-break-after:always;break-after:page}',
    'page-break-after:always').replace('.card{', '.card{page-break-after:always;')

console.log('--- 当前 CSS ---')
console.log(cssNow.split('}')[0] + '}')
console.log('')

async function probe(css, n, paperHmm, label) {
  await page.evaluate(({ css, n }) => {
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
      + '<div id="yj-print-host"><style>' + css + '</style>' + trs + '</div></body></html>')
    document.close()
  }, { css, n })

  await page.waitForTimeout(280)
  const geo = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.card')]
    return {
      cards: els.length,
      h: els.length ? Math.round(els[0].getBoundingClientRect().height * 1000) / 1000 : 0,
    }
  })
  const res = await page.cdp('Page.printToPDF', {
    printBackground: true, preferCSSPageSize: true,
    paperWidth: 75 / 25.4, paperHeight: paperHmm / 25.4,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  })
  const latin = Buffer.from(res.data, 'base64').toString('latin1')
  const pages = (latin.match(/\/Type\s*\/Page[^s]/g) || []).length
  const ok = pages === geo.cards
  return { label, n, paperHmm, cards: geo.cards, pages, h: geo.h, ok }
}

// 纸高取:名义 100mm、略小 99.9 / 99.8mm(现场真实纸偏差)
const rows = []
for (const paperH of [100, 99.9, 99.8]) {
  for (const n of [2, 3, 6]) {
    rows.push(await probe(cssOld, n, paperH, '修复前'))
    rows.push(await probe(cssNow, n, paperH, '修复后'))
  }
}

console.log('写法    纸高mm  卡数  PDF页数  卡高px    结果')
let failOld = 0, failNew = 0
for (const r of rows) {
  if (!r.ok) { if (r.label === '修复前') failOld++; else failNew++ }
  console.log(
    r.label.padEnd(7), String(r.paperHmm).padEnd(8), String(r.cards).padEnd(5),
    String(r.pages).padEnd(8), String(r.h).padEnd(9),
    r.ok ? 'PASS' : ('FAIL 多 ' + (r.pages - r.cards) + ' 页')
  )
}
console.log('')
console.log('修复前 失败 ' + failOld + ' 项 / 修复后 失败 ' + failNew + ' 项')

await task.finish({ keep: [] })
