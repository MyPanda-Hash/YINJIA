// 采购入库单「打印标识卡」(print-formats.printProductCards)出纸页数实测。
// 直接从源码里把 pageCss / cardCss 的**字符串字面量**求值出来(不手抄),再喂给浏览器。
const task = await taskSpace('semi-label-blank-page-20261208')
const page = task.page('p1')
await page.goto('about:blank')
await page.waitForTimeout(300)

const fs = await import('node:fs/promises')
const src = await fs.readFile('D:/YINJIA-main/frontend/src/business/print-formats.js', 'utf8')

// 抽出 `const pageCss = ...` 到 `const trs = []` 之间的源码,用 Function 求值(它是纯字符串拼接)
const i = src.indexOf('const pageCss =')
const j = src.indexOf('const trs = []', i)
if (i < 0 || j < 0) throw new Error('没找到 pageCss/cardCss 块')
const cssSrc = src.slice(i, j)
const css = new Function(cssSrc + '\nreturn pageCss + cardCss;')()
console.log('--- 真实 CSS(来自源码求值) ---')
console.log(css)
console.log('')

async function probe(n) {
  await page.evaluate(({ css, n }) => {
    const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    const f = (label, value) => '<div class="f"><span class="lb">' + label + '：</span>'
      + '<span class="v">' + esc(value || '') + '</span></div>'
    let trs = ''
    for (let i = 1; i <= n; i++) {
      const p = String(i).padStart(3, '0')
      trs += '<div class="card">'
        + f('订单编号', 'YJ-20261208-0' + i) + f('供应商名称', '某某供应商有限公司')
        + f('物料编码', 'CB-' + p) + f('物料规格', 'D50×120')
        + f('数　　量', String(1000 + i)) + f('批　　次', 'PL2026120' + i) + f('生产日期', '2026-12-08')
        + '<div class="qr"></div>'
        + '</div>'
    }
    document.open()
    document.write('<!doctype html><html><head><meta charset="utf-8"></head><body>'
      + '<style>' + css + '</style>' + trs + '</body></html>')
    document.close()
  }, { css, n })

  await page.waitForTimeout(300)
  const info = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.card')]
    const px = (mm) => (mm / 25.4) * 96
    return {
      cards: els.length,
      h: els.length ? Math.round(els[0].getBoundingClientRect().height * 10) / 10 : 0,
      w: els.length ? Math.round(els[0].getBoundingClientRect().width * 10) / 10 : 0,
      wantH: Math.round(px(100) * 10) / 10,
      wantW: Math.round(px(75) * 10) / 10,
    }
  })
  const res = await page.cdp('Page.printToPDF', {
    printBackground: true, preferCSSPageSize: true,
    paperWidth: 75 / 25.4, paperHeight: 100 / 25.4,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  })
  const latin = Buffer.from(res.data, 'base64').toString('latin1')
  const pages = (latin.match(/\/Type\s*\/Page[^s]/g) || []).length
  return { n, pages, ...info }
}

const out = []
for (const n of [1, 2, 3, 6, 8]) out.push(await probe(n))

console.log('目标: 卡片', out[0].wantW, '×', out[0].wantH, 'px (75×100mm)')
console.log('')
console.log('卡数  PDF页数  卡高px    卡宽px    判定')
let allOk = true
for (const r of out) {
  const sizeOk = Math.abs(r.h - r.wantH) < 6 && Math.abs(r.w - r.wantW) < 6
  const ok = r.pages === r.cards && sizeOk
  if (!ok) allOk = false
  console.log(
    String(r.cards).padEnd(5), String(r.pages).padEnd(8), String(r.h).padEnd(9),
    String(r.w).padEnd(9), ok ? 'PASS' : ('FAIL ' + (!sizeOk ? '(卡面尺寸不对)' : '(页数≠卡数)'))
  )
}
console.log('')
console.log(allOk ? '采购标识卡:页数 = 卡数,无空页' : '采购标识卡:存在问题')

await task.finish({ keep: [] })
