const task = await taskSpace('repro-qcinsp-empty-20261205')
const page = task.page('p1')
await page.waitForTimeout(500)
const s = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const t = document.querySelectorAll('table')[1]
  const tabs = [...document.querySelectorAll('.el-tabs__item, .tab')].map(txt).filter(Boolean).slice(0, 8)
  return {
    doc: (document.body.innerText.match(/单据：\s*([A-Za-z0-9\-]+)/) || [])[1] || '',
    status: (document.body.innerText.match(/草稿|已审核|审批中|已作废/) || [])[0] || '',
    detailRows: t ? t.querySelectorAll('tbody tr').length : -1,
    detailBodyText: t ? txt(t.querySelector('tbody') || t).slice(0, 120) : '',
    tabs,
  }
})
console.log(JSON.stringify(s, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/repro-qcinsp-empty-20261205/round-08-empty-doc.png' })
