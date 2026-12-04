// round-12.mjs — 量版式真相:col 的 style 宽度、实际渲染宽度、当前加载的 chunk 名
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
const served = await page.evaluate(async () => {
  const r = await fetch('/assets/MixRecordList-DHzq2Irj.js')
  const t = await r.text()
  return { status: r.status, hasNewWidth: t.includes('width:42'), hasOldWidth: t.includes('width:46') }
})
console.log('served chunk: ' + JSON.stringify(served))

const geo = await page.evaluate(() => {
  const cols = [...document.querySelectorAll('.mr-sheet colgroup col')]
  const wrap = document.querySelector('.mr-paper-wrap')
  const tbl = document.querySelector('.mr-sheet')
  return {
    colCount: cols.length,
    colStyles: cols.map((c) => c.style.width),
    colRendered: cols.map((c) => Math.round(c.getBoundingClientRect().width)),
    tableStyleWidth: tbl ? tbl.style.width : '',
    tableRect: tbl ? Math.round(tbl.getBoundingClientRect().width) : 0,
    wrapClient: wrap ? wrap.clientWidth : 0,
    wrapScroll: wrap ? wrap.scrollWidth : 0,
    resources: performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /MixRecordList|index-/.test(n)).slice(0, 6),
  }
})
console.log(JSON.stringify(geo, null, 2))
