/**
 * round-03.mjs — 探针:为什么「生产领料」列表页没有 .mp-doc 卡片(2026-12-02)
 * 只读;把列表区的分组标题/条数/空态/错误条都打出来,顺便截图。
 */
const task = await taskSpace('pick-main-material-20261104')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/pick-main-material-20261104'

await page.goto('http://localhost:5173/?mobile=1#/panelx/list/MOBILE_PICK', { timeout: 40000 })
await page.waitForTimeout(6000)

const info = await page.evaluate(() => {
  const q = (s) => document.querySelector(s)
  return {
    hash: location.hash,
    hasMp: !!q('.mp'),
    err: (q('.mp-err')?.textContent || '').trim(),
    ok: (q('.mp-ok')?.textContent || '').trim(),
    groups: [...document.querySelectorAll('.mp-grp-title')].map((g) => (g.textContent || '').trim()),
    grpNums: [...document.querySelectorAll('.mp-grp-num')].map((g) => (g.textContent || '').trim()),
    docCount: document.querySelectorAll('.mp-doc').length,
    emptyTexts: [...document.querySelectorAll('.mp-empty')].map((e) => (e.textContent || '').trim()),
    cards: document.querySelectorAll('.mp-card').length,
    // 未完成分组容器里的 HTML 片段(限 300 字)用于判断到底渲染了什么
    snippet: (document.querySelectorAll('.mp-card')[1]?.innerHTML || '').replace(/\s+/g, ' ').slice(0, 300),
  }
})
console.log(JSON.stringify(info, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { /* ignore */ }
await page.screenshot({ path: `${OUT}/round-03-pick-list.png` })
await task.finish({ keep: [] })
