// round-08.mjs — 2026-12-11 第 8 轮:点左侧单据 → 读右侧《成型配料记录》纸面,找「物料水分」那一格
const SPACE_ID = 1
const entry = (await listTaskSpaces()).find((s) => s.id === SPACE_ID)
const task = entry && entry.ownership === 'user' ? await claimTaskSpace(SPACE_ID)
  : entry && entry.ownership === 'agentDelegatedToUser' ? await takeOverTaskSpace(SPACE_ID)
  : await taskSpace(SPACE_ID)
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))

await page.click('.mr-doc', { label: '选左侧混料单' })
await page.waitForTimeout(3000)

const paper = await page.evaluate(() => {
  const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const cls = (el) => (el?.className || '').toString().slice(0, 60)
  const tables = [...document.querySelectorAll('table')].filter((t) => !t.className.includes('el-date-table'))
  return {
    sheets: tables.map((t) => ({
      cls: cls(t),
      head: [...t.querySelectorAll('thead th, thead td')].map((th) => text(th)),
      rows: [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((td) => text(td))),
    })),
    paperText: text(document.querySelector('[class*="ms-"], [class*="mr-paper"], [class*="sheet"]')).slice(0, 600),
  }
})
console.log(JSON.stringify(paper, null, 2).slice(0, 5000))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  }
  await page.waitForTimeout(500)
} catch (e) {
  console.log('restore skip: ' + e.message)
}
const shot = await page.screenshot({ path: 'C:/Users/vigna/ego/mix-moisture-weigh-20261211/round-08-混料记录纸面-物料水分.png' })
console.log({ shot })
