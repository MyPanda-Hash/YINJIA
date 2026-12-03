const task = await taskSpace('wo-insp-create-20261203')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const all = [...document.querySelectorAll('div, section, article')]
  const row = all.find((e) => (e.textContent || '').includes('GD-2026-12-0002') && e.className && String(e.className).includes('row'))
  if (!row) {
    const any = all.filter((e) => (e.textContent || '').includes('GD-2026-12-0002')).slice(-6).map((e) => ({ cls: e.className, txt: (e.textContent || '').replace(/\s+/g, ' ').slice(0, 160) }))
    return { found: false, candidates: any }
  }
  row.scrollIntoView({ block: 'center' })
  return { found: true, cls: row.className, txt: (row.textContent || '').replace(/\s+/g, ' ').slice(0, 400), html: row.outerHTML.slice(0, 600) }
})
console.log(JSON.stringify(info, null, 2))
await page.waitForTimeout(800)
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-wo-insp-create-20261203/r08-kanban-row.png' })
