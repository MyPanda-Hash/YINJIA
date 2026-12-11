// round-07.mjs — 2026-12-11 第 7 轮:电脑端「混料记录」纸面是否印出称重时填的 物料水分
// 先看页面结构(左列表项 / 右侧纸面的列头与格子),再点 PL2610210002,读「物料水分」那一格。
const SPACE_ID = 1
const entry = (await listTaskSpaces()).find((s) => s.id === SPACE_ID)
const task = entry && entry.ownership === 'user' ? await claimTaskSpace(SPACE_ID)
  : entry && entry.ownership === 'agentDelegatedToUser' ? await takeOverTaskSpace(SPACE_ID)
  : await taskSpace(SPACE_ID)
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))

await page.evaluate(() => { location.hash = '#/panelx/list/WO_MIXING_LIST' })
await page.waitForTimeout(5000)

const recon = await page.evaluate(() => {
  const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const cls = (el) => (el?.className || '').toString().slice(0, 60)
  const left = [...document.querySelectorAll('[class*="mix-"], .mr-left, .mr-list, [class*="doc"]')]
    .slice(0, 12)
    .map((el) => ({ cls: cls(el), text: text(el).slice(0, 80) }))
  const tables = [...document.querySelectorAll('table')].map((t) => ({
    cls: cls(t),
    head: [...t.querySelectorAll('thead th, thead td')].map((th) => text(th)),
    firstRow: [...(t.querySelectorAll('tbody tr')[0]?.children || [])].map((td) => text(td).slice(0, 18)),
    rows: t.querySelectorAll('tbody tr').length,
  }))
  return {
    hash: location.hash,
    title: document.title,
    pageText: text(document.querySelector('#app')).slice(0, 500),
    left,
    tables,
  }
})
console.log(JSON.stringify(recon, null, 2).slice(0, 4000))
