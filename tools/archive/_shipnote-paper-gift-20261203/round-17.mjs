// round-17:在 225mm 可用宽里量每个格子的文字盒(用 Range,不信 scrollWidth)
const task = await taskSpace('shipnote-paper-20261203')
const page = task.page('p1')
await page.goto('file:///D:/YINJIA-main/_scratch/shipnote-paper-20261203/preview-crosscode.html', { timeout: 30000 })
await page.waitForTimeout(1200)
const res = await page.evaluate(() => {
  const mm = (v) => +((v / 96) * 25.4).toFixed(1)
  const table = document.querySelector('.sheet table')
  const tr = table.getBoundingClientRect()
  const rows = [...table.querySelectorAll('tbody tr')].map((row) => {
    const cells = [...row.children].map((td) => {
      const cr = td.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(td)
      const rect = range.getBoundingClientRect()
      return {
        t: (td.textContent || '').trim().slice(0, 34),
        cellMm: mm(cr.width),
        textMm: mm(rect.width),
        overPx: +(rect.right - (cr.right - 2)).toFixed(1),
        lines: [...range.getClientRects()].filter((x) => x.width > 0).length,
      }
    })
    return { h: mm(row.getBoundingClientRect().height), cells }
  })
  return {
    tableMm: mm(tr.width),
    sheetWidthMm: mm(document.querySelector('.sheet').getBoundingClientRect().width),
    rows,
    worst: rows.flatMap((r) => r.cells).filter((c) => c.overPx > 0.5),
  }
})
console.log(JSON.stringify(res, null, 2))
await task.finish({ keep: [] })
