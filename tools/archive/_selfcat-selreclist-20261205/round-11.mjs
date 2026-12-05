// round-11: 检验数据记录单号 ↗ / 来源单号 ↗ 的落点核对（强制重载，避免 SPA 同 hash 不刷新）
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
const txt = () => page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' '))

async function openCatalogFresh() {
  await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
  await page.waitForTimeout(2000)
  await page.evaluate(() => location.reload())
  await page.waitForTimeout(5000)
}

// ① 记录单号 ↗
await openCatalogFresh()
const c1 = await page.evaluate(() => {
  const l = [...document.querySelectorAll('.catalog-sheet .cs-link')].find((x) => (x.getAttribute('title') || '').includes('跳转到该检验数据记录'))
  if (l) { l.click(); return true }
  return [...document.querySelectorAll('.catalog-sheet .cs-link')].map((x) => x.getAttribute('title'))
})
await page.waitForTimeout(2600)
const s1 = await txt()
out({ recordJump: { clicked: c1, hash: await page.evaluate(() => location.hash) } })
out({
  recordPage: {
    hasNo: s1.includes('ZZJY-2026-12-0002'),
    hasSheet: s1.includes('检验数据记录（自制）') || s1.includes('检验报告'),
    hasSourceLink: s1.includes('ZL-2026-12-0001'),
    head: s1.slice(0, 220),
  },
})
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-11-record.png', fullPage: false })

// ② 来源单号 ↗
await openCatalogFresh()
const c2 = await page.evaluate(() => {
  const l = [...document.querySelectorAll('.catalog-sheet .cs-link')].find((x) => (x.getAttribute('title') || '').includes('制程记录'))
  if (l) { l.click(); return true }
  return [...document.querySelectorAll('.catalog-sheet .cs-link')].map((x) => x.getAttribute('title'))
})
await page.waitForTimeout(3000)
const s2 = await txt()
out({ sourceJump: { clicked: c2, hash: await page.evaluate(() => location.hash) } })
out({
  sourcePage: {
    hasMaterial: s2.includes('八水合氧氯化锆'),
    hasBatch: s2.includes('20261204'),
    hasTitle: s2.includes('制程记录'),
    head: s2.slice(0, 300),
  },
})
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfcat-selreclist-20261205/round-11-src.png', fullPage: false })
task.finish({ keep: [] })
