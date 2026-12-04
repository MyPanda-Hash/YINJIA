const task = await taskSpace('repro-qcinsp-empty-20261205')
const page = task.page('p1')
const log = []

// ① 打开「删除」组的下拉,点「删除单据」
const opened = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const g = [...document.querySelectorAll('.tb-group')].find((x) => txt(x.querySelector('.act-name') || x) === '删除')
  if (!g) return 'no 删除 group'
  const caret = g.querySelector('.tb-caret')
  if (!caret) return 'no caret'
  caret.click()
  return 'caret clicked'
})
log.push({ step: 'open 删除 dropdown', opened })
await page.waitForTimeout(500)

const picked = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const items = [...document.querySelectorAll('.ctx-item')].map(txt)
  const target = [...document.querySelectorAll('.ctx-item')].find((el) => txt(el) === '删除单据')
  if (!target) return 'dropdown items: ' + JSON.stringify(items)
  target.click()
  return 'clicked 删除单据'
})
log.push({ step: 'pick 删除单据', picked })
await page.waitForTimeout(1000)

const box = await page.evaluate(() => {
  const b = document.querySelector('.el-message-box')
  return b ? (b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160) : 'no box'
})
log.push({ step: 'confirm box', box })

const confirmed = await page.evaluate(() => {
  const b = document.querySelector('.el-message-box')
  if (!b) return 'no box'
  const btn = [...b.querySelectorAll('button')].find((x) => /确定|确认/.test((x.textContent || '').trim()))
  if (!btn) return 'no confirm button'
  btn.click()
  return 'confirmed'
})
log.push({ step: 'confirm', confirmed })

// ② 立刻抓提示(ElMessage 约 3s 自动消失)
await page.waitForTimeout(700)
const toast = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    messages: [...document.querySelectorAll('.el-message')].map(txt),
    doc: (document.body.innerText.match(/单据：\s*([A-Za-z0-9\-]+)/) || [])[1] || '',
    statusChip: txt(document.querySelector('.doc-status')),
  }
})
log.push({ step: 'toast', ...toast })
await page.screenshot({ path: 'C:/Users/Lenovo/ego/repro-qcinsp-empty-20261205/round-21-downstream-block.png' })
await page.waitForTimeout(400)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/repro-qcinsp-empty-20261205/round-21b-downstream-block.png' })
console.log(JSON.stringify(log, null, 2))
