const task = await useTaskSpace('qc-insp-rec-rail-20261216')
const page = task.page('p1')

const snap = async () => page.evaluate(() => ({
  tabs: [...document.querySelectorAll('.doc-select-rail .dsr-tab')].map((el) => ({
    text: (el.textContent || '').trim(), active: el.classList.contains('active'),
  })),
  count: (document.querySelector('.doc-select-rail .dsr-count-text')?.textContent || '').replace(/\s+/g, ' ').trim(),
  range: [...document.querySelectorAll('.doc-select-rail *')].map((el) => (el.textContent || '').trim()).find((t) => /^第 \d+\/\d+ 页/.test(t)) || '',
  firstRow: [...document.querySelectorAll('.doc-select-rail tbody tr')].slice(0, 1).map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())),
  docChip: (document.querySelector('.panelx-list .tools .doc-chip')?.textContent || '').replace(/\s+/g, ' ').trim(),
  firstHead: (document.querySelector('.qc-rec-sheet')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
}))

// 回到待处理
await page.click('loc=css:.doc-select-rail .dsr-tab:has-text("待处理")')
await page.waitForFunction(() => {
  const t = [...document.querySelectorAll('.doc-select-rail .dsr-tab')].find((el) => el.classList.contains('active'))
  return t && (t.textContent || '').trim() === '待处理'
}, undefined, { timeout: 10000 })
await page.waitForTimeout(1200)
console.log('=== 待处理 第1页 ===')
console.log(JSON.stringify(await snap(), null, 2))

// 点下一页 ▶（翻页条里 title=下一页 的按钮）
const next = await page.evaluate(() => {
  const els = [...document.querySelectorAll('.doc-select-rail [title="下一页"]')]
  if (!els.length) return 0
  els[0].click()
  return els.length
})
console.log('nextButtons=' + next)
await page.waitForTimeout(1500)
console.log('=== 待处理 第2页 ===')
console.log(JSON.stringify(await snap(), null, 2))

// 点第二页第一行切换单据
await page.click('loc=css:.doc-select-rail tbody tr:nth-child(1)')
await page.waitForTimeout(800)
console.log('=== 点击第2页第一行后 ===')
console.log(JSON.stringify(await snap(), null, 2))

const shot = await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-insp-rec-rail-20261216/round-03-page2.png' })
console.log('screenshot=' + shot)
