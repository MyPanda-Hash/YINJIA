// round-05.mjs — 2026-12-11 第 5 轮:半成品称重 · 打标页(物料水分的新落点)
// ① 看页面:水分输入框在不在、提示在不在、「称重提交」是否因没填水分而点不亮;
// ② 打服务端:不带 物料水分 调 /px/semi/print/weigh(FastFail 应 400 且**不落任何数据**)。
const SPACE_ID = 1
const entry = (await listTaskSpaces()).find((s) => s.id === SPACE_ID)
const task = entry && entry.ownership === 'user' ? await claimTaskSpace(SPACE_ID)
  : entry && entry.ownership === 'agentDelegatedToUser' ? await takeOverTaskSpace(SPACE_ID)
  : await taskSpace(SPACE_ID)
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))

await page.evaluate(() => {
  location.hash = '#/panelx/list/MOBILE_SEMI_PRINT/doc?docNo=PL2610210002&from=mix'
})
await page.waitForTimeout(4500)

const view = await page.evaluate(() => {
  const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const btn = [...document.querySelectorAll('button')].find((b) => text(b).includes('称重提交'))
  const mois = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('8.5'))
  return {
    hash: location.hash,
    title: text(document.querySelector('.sd-title')),
    sub: text(document.querySelector('.sd-sub2')),
    err: text(document.querySelector('.sd-err')),
    state: text(document.querySelector('.sd-state')),
    kv: [...document.querySelectorAll('.sd-kv')].map((el) => text(el)),
    moistureInput: mois ? { ph: mois.placeholder, val: mois.value, disabled: mois.disabled } : null,
    moistureHint: text(document.querySelector('.sd-qty-tip.is-warn')),
    submit: btn ? { text: text(btn), disabled: btn.disabled } : null,
    pieces: document.querySelectorAll('.sd-line').length,
  }
})
console.log(JSON.stringify(view, null, 2))

// 服务端必填:不带 物料水分
const token = await page.evaluate(() => localStorage.getItem('mes_token'))
const r1 = await page.fetch('/api/px/semi/print/weigh', {
  method: 'POST',
  headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + token },
  body: JSON.stringify({ 混料单号: 'PL2610210002', 重量: 1.5, 来源: 'MIX' }),
})
console.log({ noMoistureStatus: r1.status, body: r1.body })

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  }
  await page.waitForTimeout(500)
} catch (e) {
  console.log('restore skip: ' + e.message)
}
const shot = await page.screenshot({ path: 'C:/Users/vigna/ego/mix-moisture-weigh-20261211/round-05-称重页-水分必填.png' })
console.log({ shot })
