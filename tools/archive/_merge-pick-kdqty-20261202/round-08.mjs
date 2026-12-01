// round-08:翻几页扫数量列,找出「剩余>金蝶未入库(橙色)」与「无金蝶值(灰斜体*)」的真实行
const task = await taskSpace('merge-pick-kdqty-20261202')
const page = task.page('p1')
await page.evaluate(() => { location.hash = '#/panelx/list/PU_ORDER' })
await page.waitForTimeout(6000)

// 打开选单弹窗
await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const group = [...document.querySelectorAll('.tb-group')].find((g) => txt(g).startsWith('生单'))
  ;(group?.querySelector('.tb-caret') || group)?.click()
  await sleep(900)
  const mergeEl = [...document.querySelectorAll('body *')].find((el) => txt(el) === '合单生单')
  mergeEl?.click()
  await sleep(1500)
})

const scan = async () => page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const box = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('选择采购订单'))
  if (!box) return { err: 'no dialog' }
  const out = []
  for (const tr of box.querySelectorAll('.el-table__body tbody tr')) {
    const tds = [...tr.querySelectorAll('td')]
    const texts = tds.map(txt)
    const span = tds.map((td) => td.querySelector('span.mpd-over, span.mpd-kd-fallback, td span[title]')).find(Boolean)
      || [...tr.querySelectorAll('td span')].find((s) => s.hasAttribute('title'))
    if (!span) continue
    out.push({
      no: texts[2],
      line: texts[6],
      mat: texts[7],
      qty: texts[11],
      kd: (span.textContent || '').trim(),
      title: span.getAttribute('title'),
      cls: span.className,
    })
  }
  return { rows: out, page: txt(box.querySelector('.el-pagination .is-active') || {}) }
})

const found = []
for (let p = 1; p <= 6; p++) {
  const data = await scan()
  if (data.err) { console.log('page ' + p + ' err: ' + data.err); break }
  const hot = data.rows.filter((r) => r.cls.includes('mpd-over') || r.cls.includes('mpd-kd-fallback'))
  console.log('page ' + p + ' rows=' + data.rows.length + ' 特殊=' + hot.length)
  if (hot.length) { found.push({ page: p, hot }) ; console.log(JSON.stringify(hot, null, 2)) }
  if (p < 6) {
    await page.evaluate(() => {
      const next = [...document.querySelectorAll('.el-dialog .el-pagination button')].find((b) => (b.textContent || '').includes('>') || b.className.includes('next'))
      next?.click()
    })
    await page.waitForTimeout(3000)
  }
}
console.log('SUMMARY: ' + JSON.stringify(found.map((f) => ({ page: f.page, n: f.hot.length }))))
