// round-10: 8090 打包版验 75×100 竖版标识卡（录入页预览 + 查询页弹窗），并读入口 chunk。
const DIR = 'C:/Users/vigna/ego/selfmade-label-20261210'
const task = await taskSpace('selfmade-label-20261210')
const page = task.page('p1')

await page.goto('http://127.0.0.1:8090/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(4500)
await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const byPh = (kw) => ins.find((i) => (i.placeholder || '').includes(kw))
  setVal(byPh('BK1-D/10'), 'BK1-D/10')
  setVal(byPh('261025'), '261025')
  setVal(byPh('25.5'), '12.5')
})
await page.waitForTimeout(1800)
const entry = await page.evaluate(() => {
  let el = document.querySelector('.sme-page')
  while (el) {
    if (el.scrollWidth > el.clientWidth + 4) el.scrollLeft = el.scrollWidth
    el = el.parentElement
  }
  const card = document.querySelector('.sme-card')
  const rows = card ? [...card.querySelectorAll('.sme-card-row')] : []
  return {
    chunk: [...document.querySelectorAll('script[src]')].map((s) => s.src).find((s) => s.includes('index-')) || '',
    rows: rows.map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()),
    flexDir: card ? getComputedStyle(card).flexDirection : '',
    qrAlign: card && card.querySelector('.sme-card-qr') ? getComputedStyle(card.querySelector('.sme-card-qr')).alignSelf : '',
    hasImg: !!(card && card.querySelector('img')),
  }
})
console.log(JSON.stringify(entry, null, 2))
await page.screenshot({ path: DIR + '/round-10-8090-entry.png' })

await page.goto('http://127.0.0.1:8090/#/rd/selfmadeQuery', { timeout: 60000 })
await page.waitForTimeout(4000)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.el-table__body button')].find((b) => (b.textContent || '').includes('打印二维码'))
  if (btn) btn.click()
})
await page.waitForTimeout(1200)
const dialog = await page.evaluate(() => {
  const card = document.querySelector('.smq-lblcard')
  const d = document.querySelector('.el-dialog')
  return {
    title: (d && d.querySelector('.el-dialog__title') ? d.querySelector('.el-dialog__title').textContent : '') || '',
    rows: [...(d ? d.querySelectorAll('.smq-lblcard-row') : [])].map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim()),
    flexDir: card ? getComputedStyle(card).flexDirection : '',
    hasImg: !!(d && d.querySelector('.smq-lblcard-qr img')),
    buttons: d ? [...d.querySelectorAll('button')].map((b) => (b.textContent || '').trim()).filter(Boolean) : [],
  }
})
console.log(JSON.stringify(dialog, null, 2))
await page.screenshot({ path: DIR + '/round-10-8090-dialog.png' })
await page.evaluate(() => {
  const d = document.querySelector('.el-dialog')
  const btn = d && [...d.querySelectorAll('button')].find((b) => (b.textContent || '').includes('关闭'))
  if (btn) btn.click()
})
