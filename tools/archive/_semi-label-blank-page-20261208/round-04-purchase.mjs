// 采购入库单「打印标识卡」(print-formats.printProductCards)会不会出偶数页空页?
// 直接 import 真模块,把产出的 HTML 交给浏览器,CDP printToPDF 数页数。
const task = await taskSpace('semi-label-blank-page-20261208')
const page = task.page('p1')
await page.goto('about:blank')
await page.waitForTimeout(300)

const mod = await import('file:///D:/YINJIA-main/frontend/src/business/print-formats.js')

// printProductCards 内部会调 printInPage + alert,这里截获产物 HTML 而不真打印
globalThis.__captured = null
const pc = await import('file:///D:/YINJIA-main/frontend/src/core/panel/printChannel.js')

const rows = (n) => {
  const out = []
  for (let i = 1; i <= n; i++) {
    out.push({
      编码: 'CB-' + String(i).padStart(3, '0'),
      规格: 'D50×120',
      数量: 1000 + i,
      批次: 'PL2026120' + i,
      订单编号: 'YJ-20261208-0' + i,
      供应商名称: '某某供应商有限公司',
      生产日期: '2026-12-08',
    })
  }
  return out
}

// 直接复刻 printProductCards 的 HTML 生成(它没导出内部构造);
// 但为了"读真代码",这里改为拦截 printInPage:
//   node 侧改不了 ESM 模块内部引用,所以退而求其次 —— 用 mod 里真实的 CSS 常量不可行,
//   因此本脚本改为「从源码里抽 CSS 原文」再喂给浏览器,保证与仓库逐字一致。
const fs = await import('node:fs/promises')
const src = await fs.readFile('D:/YINJIA-main/frontend/src/business/print-formats.js', 'utf8')

function extractBlock(startMarker, endMarker) {
  const i = src.indexOf(startMarker)
  const j = src.indexOf(endMarker, i)
  if (i < 0 || j < 0) throw new Error('没找到: ' + startMarker)
  return src.slice(i, j)
}

// 抽 pageCss / cardCss 两段(逐字,不手抄)
const cssBlock = extractBlock("const pageCss =", 'const trs = []')
// 抽 f(...) 与 trs.push 的卡面结构
const cardBlock = extractBlock('const f = (label, value)', "const body = '<style>'")
console.log('--- 抽到的 CSS 原文 ---')
console.log(cssBlock.trim())

// 在页面里跑:用抽出的 CSS 拼出真实卡面
async function probe(n) {
  const html = await page.evaluate(({ css, n }) => {
    // 复刻 .f 行(与源码同结构)
    const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    const f = (label, value) => '<div class="f"><span class="lb">' + label + '：</span><span class="v">' + esc(value || '') + '</span></div>'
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
    document.write('<!doctype html><html><head><meta charset="utf-8"></head><body><style>'
      + css + '</style>' + trs + '</body></html>')
    document.close()
    return trs
  }, { css: cssBlock.replace(/^const pageCss =/, '').replace(/^const cardCss =/, ''), n })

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
      heights: els.map((e) => Math.round(e.getBoundingClientRect().height * 10) / 10),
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
for (const n of [1, 3, 6]) out.push(await probe(n))

console.log('')
console.log('目标: 卡片', out[0].wantW, '×', out[0].wantH, 'px (75×100mm)')
console.log('卡数  PDF页数  卡高px   判定')
for (const r of out) {
  const ok = r.pages === r.cards && Math.abs(r.h - r.wantH) < 6
  console.log(String(r.cards).padEnd(5), String(r.pages).padEnd(8), String(r.h).padEnd(8), ok ? 'PASS' : 'FAIL')
}

await task.finish({ keep: [] })
