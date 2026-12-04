const task = await taskSpace('repro-qcinsp-empty-20261205')
const page = task.page('p1')
const log = []
const state = async (tag) => {
  const s = await page.evaluate(() => {
    const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    const t = document.querySelectorAll('table')[1]
    return {
      doc: (document.body.innerText.match(/单据：\s*([A-Za-z0-9\-]+)/) || [])[1] || '',
      detailRows: t ? t.querySelectorAll('tbody tr').length : -1,
      msg: [...document.querySelectorAll('.el-message')].map(txt).slice(0, 2),
      box: document.querySelector('.el-message-box') ? txt(document.querySelector('.el-message-box')).slice(0, 120) : '',
    }
  })
  log.push({ tag, ...s })
  return s
}
const clickDeleteBtn = () => page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const b = [...document.querySelectorAll('button, span, div')]
    .filter((el) => txt(el) === '删除' && el.offsetParent !== null && el.children.length <= 1)[0]
  if (b) b.click()
  return !!b
})
const tickRow = () => page.evaluate(() => {
  const boxes = [...document.querySelectorAll('.el-checkbox')].filter((cb) => cb.closest('tr') && cb.closest('tr').textContent.includes('68*48.5'))
  if (!boxes.length) return 'row checkbox not found'
  boxes[0].click()
  return 'ticked'
})
const confirmBox = () => page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  if (!box) return 'no box'
  const btn = [...box.querySelectorAll('button')].find((b) => /确定|确认/.test((b.textContent || '').trim()))
  if (!btn) return 'no confirm btn'
  btn.click()
  return 'confirmed'
})

await state('start')
await clickDeleteBtn()
await page.waitForTimeout(1200)
await state('after 删除 #1')
console.log(JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.el-message')].map((e) => (e.textContent || '').trim())), null, 2))

console.log(JSON.stringify({ tick: await tickRow() }))
await page.waitForTimeout(600)
await clickDeleteBtn()
await page.waitForTimeout(1500)
const mid = await state('after 删除 #2')
if (mid.box) {
  console.log(JSON.stringify({ confirm: await confirmBox() }))
  await page.waitForTimeout(5000)
}
await state('final')
await page.screenshot({ path: 'C:/Users/Lenovo/ego/repro-qcinsp-empty-20261205/round-07-after-delete.png' })
console.log(JSON.stringify(log, null, 2))
