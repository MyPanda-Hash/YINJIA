const task = await taskSpace('repro-qcinsp-empty-20261205')
const page = task.page('p1')
const log = []
const snap = async (tag) => {
  const s = await page.evaluate(() => {
    const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    const t = document.querySelectorAll('table')[1]
    return {
      doc: (document.body.innerText.match(/单据：\s*([A-Za-z0-9\-]+)/) || [])[1] || '',
      detailRows: t ? t.querySelectorAll('tbody tr').length : -1,
      msg: [...document.querySelectorAll('.el-message')].map(txt).slice(0, 3),
      box: document.querySelector('.el-message-box') ? txt(document.querySelector('.el-message-box')).slice(0, 140) : '',
    }
  })
  log.push({ tag, ...s })
  return s
}
// 勾选明细第一行的复选框(索引 0 通常是表头全选)
const tickFirst = () => page.evaluate(() => {
  const boxes = [...document.querySelectorAll('.el-checkbox')]
  const data = boxes.filter((cb) => cb.closest('tr') && cb.closest('tr').querySelectorAll('td').length > 0 && !cb.closest('thead'))
  const target = data.find((cb) => {
    const tr = cb.closest('tr')
    const cells = [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()).filter(Boolean)
    return cells.length >= 3
  }) || data[0]
  if (!target) return 'no data-row checkbox'
  target.click()
  return 'ticked'
})
const clickDelete = () => page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const b = [...document.querySelectorAll('button, span, div')]
    .filter((el) => txt(el) === '删除' && el.offsetParent !== null && el.children.length <= 1)[0]
  if (b) b.click()
  return !!b
})
const confirm = () => page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  if (!box) return 'no box'
  const btn = [...box.querySelectorAll('button')].find((b) => /确定|确认/.test((b.textContent || '').trim()))
  if (!btn) return 'no confirm btn'
  btn.click()
  return 'confirmed'
})

await snap('start')
console.log(JSON.stringify({ tick: await tickFirst() }))
await page.waitForTimeout(600)
await clickDelete()
await page.waitForTimeout(1600)
const mid = await snap('after 删除')
if (mid.box) {
  console.log(JSON.stringify({ confirm: await confirm() }))
  await page.waitForTimeout(3000)
}
await snap('final')
await page.screenshot({ path: 'C:/Users/Lenovo/ego/repro-qcinsp-empty-20261205/round-11-frontend-guard.png' })
console.log(JSON.stringify(log, null, 2))
