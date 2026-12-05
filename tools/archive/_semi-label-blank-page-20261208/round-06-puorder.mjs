// 采购订单「打印标识卡」空页复现 —— 按现场真实数据形态压测 printProductCards 的 CSS。
// 之前的测试用的是短名(「某某供应商有限公司」),所有卡等高,看不出问题。
// 现场:供应商名可能很长(折行)、规格很长、数量 4 位数 —— 卡面内容高度不齐。
// 关键怀疑:`.card{height:100mm;page-break-after:always}` 每张卡**恰好占满一页**,
//           浏览器在"卡高 == 页高"时分页边界极易多吐一张白纸(内容一高就撑破 ⇒ 第2页)。
const task = await taskSpace('semi-label-blank-page-20261208')
const page = task.page('p1')
await page.goto('about:blank')
await page.waitForTimeout(300)

const fs = await import('node:fs/promises')
const src = await fs.readFile('D:/YINJIA-main/frontend/src/business/print-formats.js', 'utf8')
const i = src.indexOf('const pageCss =')
const j = src.indexOf('const trs = []', i)
const css = new Function(src.slice(i, j) + '\nreturn pageCss + cardCss;')()

// 现场形态:长短不一的卡
const CASES = {
  短名: (i) => ({ 供: '某某公司', 规: 'D50', 量: '1000' }),
  长名: (i) => ({ 供: '宁波市北仑区春晓镇某某精密五金制品有限公司杭州分公司', 规: 'D50×120×1.5', 量: '2450' }),
  超长名: (i) => ({ 供: '宁波市北仑区春晓镇某某精密五金制品有限公司杭州分公司（一分厂）镀锌车间', 规: 'D50×120×1.5×M8×长规格型号超长测试', 量: '999999' }),
  混合: (i) => i % 2 === 0
    ? { 供: '某某公司', 规: 'D50', 量: '1000' }
    : { 供: '宁波市北仑区春晓镇某某精密五金制品有限公司杭州分公司', 规: 'D50×120×1.5', 量: '2450' },
}

async function probe(caseName, n) {
  await page.evaluate(({ css, n, caseName }) => {
    const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    const f = (label, value) => '<div class="f"><span class="lb">' + label + '：</span>'
      + '<span class="v">' + esc(value || '') + '</span></div>'
    const mk = (i) => {
      if (caseName === '短名') return { 供: '某某公司', 规: 'D50', 量: '1000' }
      if (caseName === '长名') return { 供: '宁波市北仑区春晓镇某某精密五金制品有限公司杭州分公司', 规: 'D50×120×1.5', 量: '2450' }
      if (caseName === '超长名') return { 供: '宁波市北仑区春晓镇某某精密五金制品有限公司杭州分公司（一分厂）镀锌车间', 规: 'D50×120×1.5×M8×长规格型号超长测试', 量: '999999' }
      return i % 2 === 0 ? { 供: '某某公司', 规: 'D50', 量: '1000' }
        : { 供: '宁波市北仑区春晓镇某某精密五金制品有限公司杭州分公司', 规: 'D50×120×1.5', 量: '2450' }
    }
    let trs = ''
    for (let i = 1; i <= n; i++) {
      const d = mk(i)
      trs += '<div class="card">'
        + f('订单编号', 'YJ-20261208-000' + i) + f('供应商名称', d.供)
        + f('物料编码', 'CB-' + String(i).padStart(3, '0')) + f('物料规格', d.规)
        + f('数　　量', d.量) + f('批　　次', 'PL2026120' + i) + f('生产日期', '2026-12-08')
        + '<div class="qr"></div>' + '</div>'
    }
    document.open()
    document.write('<!doctype html><html><head><meta charset="utf-8"></head><body>'
      + '<style>' + css + '</style>' + trs + '</body></html>')
    document.close()
  }, { css, n, caseName })

  await page.waitForTimeout(300)
  const info = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.card')]
    const px = (mm) => (mm / 25.4) * 96
    return {
      cards: els.length,
      heights: els.map((e) => Math.round(e.getBoundingClientRect().height * 10) / 10),
      wantH: Math.round(px(100) * 10) / 10,
      // 卡内内容实际高度(判断是否溢出 100mm)
      contentH: els.length ? Math.round((els[0].scrollHeight) * 10) / 10 : 0,
    }
  })
  const res = await page.cdp('Page.printToPDF', {
    printBackground: true, preferCSSPageSize: true,
    paperWidth: 75 / 25.4, paperHeight: 100 / 25.4,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  })
  const latin = Buffer.from(res.data, 'base64').toString('latin1')
  const pages = (latin.match(/\/Type\s*\/Page[^s]/g) || []).length
  return { caseName, n, pages, ...info }
}

const out = []
for (const c of Object.keys(CASES)) {
  for (const n of [3, 6]) out.push(await probe(c, n))
}

console.log('纸: 75×100mm, 卡高目标', out[0].wantH, 'px')
console.log('')
console.log('场景      卡数  PDF页数  卡高px   判定')
let anyFail = false
for (const r of out) {
  const ok = r.pages === r.cards
  if (!ok) anyFail = true
  console.log(
    r.caseName.padEnd(9), String(r.cards).padEnd(5), String(r.pages).padEnd(8),
    String(r.heights[0]).padEnd(8), ok ? 'PASS' : ('FAIL 多出 ' + (r.pages - r.cards) + ' 页')
  )
}
console.log('')
console.log(anyFail ? '⚠ 找到空页复现条件' : '所有场景均无空页')

await task.finish({ keep: [] })
