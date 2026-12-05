// round-24: 目录看到新行 → ↗ 打开记录 → 抓纸面结构（抬头/检验项/下拉）
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const cat = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    rows: [...document.querySelectorAll('.catalog-sheet tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map(t)),
    locate: !!document.querySelector('.cs-locate'),
  }
})
out({ catalog: cat })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-24-catalog.png', fullPage: false })

// 点 ↗ 打开记录
const clicked = await page.evaluate(() => {
  const l = [...document.querySelectorAll('.catalog-sheet .cs-link')].find((x) => (x.getAttribute('title') || '').includes('跳转到该检验数据记录'))
  if (l) { l.click(); return true }
  return false
})
await page.waitForTimeout(4000)
const rec = await page.evaluate(() => {
  const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const sheet = document.querySelector('.qc-rec-sheet')
  return {
    hash: location.hash,
    hasSheet: !!sheet,
    title: sheet ? t(sheet.querySelector('.qr-title, .qr-head-title')) : '',
    headInputs: sheet ? [...sheet.querySelectorAll('.qr-head-table input')].map((i) => i.value) : [],
    items: sheet ? [...sheet.querySelectorAll('.qr-table tbody tr')].map((tr) => t(tr)) : [],
    selects: sheet ? [...sheet.querySelectorAll('.el-select')].map((s) => t(s)) : [],
    bodyHead: (document.body.innerText || '').slice(0, 280),
  }
})
out({ clicked, record: rec })
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/round-24-record.png', fullPage: false })
task.finish({ keep: [] })
