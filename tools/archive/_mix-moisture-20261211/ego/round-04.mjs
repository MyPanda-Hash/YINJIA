// round-04.mjs — 2026-12-11 第 4 轮:先看清 localStorage 里的会话载荷(isAdmin/visiblePanels),
// 再用 hash 方式进「提交本锅」页(不整页 reload),打印当前路由与页面关键节点。
const SPACE_ID = 1
const entry = (await listTaskSpaces()).find((s) => s.id === SPACE_ID)
const task = entry && entry.ownership === 'user' ? await claimTaskSpace(SPACE_ID)
  : entry && entry.ownership === 'agentDelegatedToUser' ? await takeOverTaskSpace(SPACE_ID)
  : await taskSpace(SPACE_ID)
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))

const local = await page.evaluate(() => {
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null') } catch { return localStorage.getItem(k) } }
  return {
    hash: location.hash,
    hasToken: !!localStorage.getItem('mes_token'),
    user: read('mes_user'),
    factory: read('mes_factory'),
  }
})
console.log('--- localStorage ---')
console.log(JSON.stringify(local, null, 2).slice(0, 2500))

// 用 hash 导航(与用户手敲地址等价),等路由落定
await page.evaluate(() => {
  location.hash = '#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-10-0089&line=3'
})
await page.waitForTimeout(4500)

const info = await page.evaluate(() => {
  const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const cards = [...document.querySelectorAll('.mp-card')]
  const paramCard = cards.find((el) => text(el).includes('工艺参数'))
  return {
    url: location.href,
    hash: location.hash,
    docTitle: document.title,
    mpExists: !!document.querySelector('.mp'),
    title: text(document.querySelector('.mp-title')),
    sub: text(document.querySelector('.mp-sub2')),
    err: text(document.querySelector('.mp-err')),
    ok: text(document.querySelector('.mp-ok')),
    cardHeads: cards.map((c) => text(c.querySelector('.mp-sec')).slice(0, 40)),
    hasParamCard: !!paramCard,
    paramCardText: text(paramCard),
    paramsInputs: paramCard
      ? [...paramCard.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, val: i.value, type: i.type }))
      : [],
    anyMoistureInput: !!document.querySelector('input[placeholder*="8.5"]'),
  }
})
console.log(JSON.stringify(info, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  }
  await page.waitForTimeout(500)
} catch (e) {
  console.log('restore skip: ' + e.message)
}
const shot = await page.screenshot({ path: 'C:/Users/vigna/ego/mix-moisture-weigh-20261211/round-04-提交本锅-工艺参数.png' })
console.log({ shot })
