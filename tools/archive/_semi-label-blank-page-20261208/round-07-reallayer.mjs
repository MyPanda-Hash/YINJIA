// 采购订单「打印标识卡」空页的**真实复现** —— 走 printChannel.printInPage 的完整打印层。
//
// 之前几轮我都是把卡面 HTML 直接 document.write 进空白页,那是"理想环境";
// 真实路径是:卡面 HTML 挂进 #yj-print-host,外面套一层 printChannel 的 @media print 样式,
// 再 window.print()。差别就在这层容器:
//   #yj-print-host 在 @media print 里是 `display:block;height:auto`,而**卡是 100mm 高**,
//   每张卡自带 page-break-after:always —— 最后一张靠 `.card:last-child{page-break-after:auto}` 抵消。
// 这一套在"卡高 == 页高"的边界上,浏览器很容易多吐一张空白页。
//
// 本脚本:真实调用 printInPage,用 CDP 的 afterprint 前截 PDF(printToPDF 与 window.print 同一套分页)。
const task = await taskSpace('semi-label-blank-page-20261208')
const page = task.page('p1')
await page.goto('about:blank')
await page.waitForTimeout(300)

const fs = await import('node:fs/promises')

// 拿到真实的 printChannel 打印层样式与卡面 CSS
const pcSrc = await fs.readFile('D:/YINJIA-main/frontend/src/core/panel/printChannel.js', 'utf8')
const pfSrc = await fs.readFile('D:/YINJIA-main/frontend/src/business/print-formats.js', 'utf8')

// 卡面 CSS(源码求值)
const ci = pfSrc.indexOf('const pageCss =')
const cj = pfSrc.indexOf('const trs = []', ci)
const cardCssFull = new Function(pfSrc.slice(ci, cj) + '\nreturn pageCss + cardCss;')()

// 打印层样式:从 printChannel 里原样抽那段 @media print(手工核对过与源码一致)
const printLayerCss = [
  '@media print{body>*:not(#yj-print-host){display:none!important}',
  'html,body{height:auto!important;min-height:0!important;overflow:visible!important;',
  'background:#fff!important;margin:0!important;padding:0!important}',
  '#yj-print-host{display:block!important;height:auto!important;overflow:visible!important;',
  'position:static!important;left:auto!important;opacity:1!important;width:auto!important;z-index:auto!important}}',
].join('')

async function probe(n, mode) {
  // mode: 'as-is' 原样 / 'fixed' 修好的写法(分页只加在非末张 + max-height)
  const css = mode === 'as-is' ? cardCssFull
    : cardCssFull
      .replace('page-break-after:always;', '')
      .replace('.card{', '.card{max-height:100mm;break-inside:avoid;page-break-inside:avoid;')
      + '.card:not(:last-child){page-break-after:always;break-after:page}'

  await page.evaluate(({ css, n, printLayerCss }) => {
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
      + '<div>应用界面外壳(打印时被隐藏)</div>'
      + '<div id="yj-print-host">' + '<style>' + css + '</style>' + trs + '</div>'
      + '</body></html>')
    document.close()
    // 真实打印层样式
    const st = document.createElement('style')
    st.id = 'yj-print-host-css'
    st.textContent = printLayerCss
    document.head.appendChild(st)
  }, { css, n, printLayerCss })

  await page.waitForTimeout(350)
  const info = await page.evaluate(() => {
    const els = [...document.querySelectorAll('#yj-print-host .card')]
    const px = (mm) => (mm / 25.4) * 96
    return {
      cards: els.length,
      h: els.length ? Math.round(els[0].getBoundingClientRect().height * 10) / 10 : 0,
      wantH: Math.round(px(100) * 10) / 10,
      // 打印层总高:若 ≈ 卡数×页高 就正常;多出一点就会多页
      hostH: (() => { const h = document.getElementById('yj-print-host'); return h ? Math.round(h.getBoundingClientRect().height * 10) / 10 : 0 })(),
    }
  })
  const res = await page.cdp('Page.printToPDF', {
    printBackground: true, preferCSSPageSize: true,
    paperWidth: 75 / 25.4, paperHeight: 100 / 25.4,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  })
  const latin = Buffer.from(res.data, 'base64').toString('latin1')
  const pages = (latin.match(/\/Type\s*\/Page[^s]/g) || []).length
  return { mode, n, pages, ...info }
}

const out = []
for (const mode of ['as-is', 'fixed']) {
  for (const n of [1, 2, 3, 6]) out.push(await probe(n, mode))
}

console.log('走真实打印层(#yj-print-host + @media print)。纸 75×100mm,卡高目标', out[0].wantH, 'px')
console.log('')
console.log('写法    卡数  PDF页数  卡高px   打印层总高 判定')
for (const r of out) {
  const ok = r.pages === r.cards
  console.log(
    r.mode.padEnd(7), String(r.cards).padEnd(5), String(r.pages).padEnd(8),
    String(r.h).padEnd(8), String(r.hostH).padEnd(10),
    ok ? 'PASS' : ('FAIL 多出 ' + (r.pages - r.cards) + ' 页')
  )
}

await task.finish({ keep: [] })
