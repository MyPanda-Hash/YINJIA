const task = await useTaskSpace('mix-job-20261214')
const page = task.page('p1')
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
if (!await page.evaluate(()=>document.body.innerText.includes('测试库'))) throw Error('Only use the test ledger')
await page.click('text="PL2610210002"')
await page.waitForSelector('css=.mr-sheet tbody tr', {timeout:8000})
const result = await page.evaluate(() => {
  const el = document.querySelector('.mr-sheet')
  const row = el.tBodies[0].rows[0]
  return {headers: Array.from(el.querySelectorAll('th'),th=>th.textContent), rows: el.tBodies[0].rows.length,
    merged: el.querySelectorAll('td[rowspan="5"]').length, first: Array.from(row.cells,td=>td.innerText),
    extra:document.querySelectorAll('.mr-pots, .mr-weights,.weigh-history').length,
    overflow:document.documentElement.scrollWidth - innerWidth, title:document.querySelector('.mr-paper-head').innerText }
})
console.log(result)
if (result.headers.length!==17 || result.headers[6]!=='添加比例' || result.rows!==5 || result.extra || result.merged!==11 || !/^[\d.]+%$/.test(result.first[6])) throw Error('Unexpected record layout')
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-mix-format-20261214/pc.png'})
console.log((await page.snapshot()).split('\n').filter(x=>/打印|当前单据|YJ-QR-147/.test(x)).slice(-7))
