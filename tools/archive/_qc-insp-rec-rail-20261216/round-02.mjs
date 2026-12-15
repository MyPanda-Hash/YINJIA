const task = await useTaskSpace('qc-insp-rec-rail-20261216')
const page = task.page('p1')

const dump = async () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('.doc-select-rail tbody tr')]
  const cells = rows.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim()))
  const statuses = {}
  for (const r of cells) {
    const s = r[r.length - 1] || ''
    statuses[s] = (statuses[s] || 0) + 1
  }
  return {
    tabs: [...document.querySelectorAll('.doc-select-rail .dsr-tab')].map((el) => ({
      text: (el.textContent || '').trim(), active: el.classList.contains('active'),
    })),
    count: (document.querySelector('.doc-select-rail .dsr-count-text')?.textContent || '').replace(/\s+/g, ' ').trim(),
    pager: [...document.querySelectorAll('.doc-select-rail button, .doc-select-rail span')].map((el) => (el.textContent || '').trim()).filter((t) => /第\s*\d|1-50/.test(t)).join(' | '),
    statuses,
    firstRows: cells.slice(0, 3),
  }
})

console.log('=== 待处理 ===')
console.log(JSON.stringify(await dump(), null, 2))

await page.click('loc=css:.doc-select-rail .dsr-tab:has-text("全部")')
await page.waitForFunction(() => {
  const t = [...document.querySelectorAll('.doc-select-rail .dsr-tab')].find((el) => el.classList.contains('active'))
  return t && (t.textContent || '').trim() === '全部'
}, undefined, { timeout: 10000 })
await page.waitForTimeout(1500)
console.log('=== 全部 ===')
console.log(JSON.stringify(await dump(), null, 2))

const shot = await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-insp-rec-rail-20261216/round-02-all.png' })
console.log('screenshot=' + shot)
