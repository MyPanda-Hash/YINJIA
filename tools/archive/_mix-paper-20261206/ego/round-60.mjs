// round-60.mjs — 2026-12-07:已完成单据上「补打标识卡」
//   ① 已完成行有按钮 ② 没称过件的单 → 提示去称重 ③ 有件的单 → 打印层出 N 张(用桩替换 window.print)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
try { await page.cdp('Network.clearBrowserCache', {}) } catch (e) { console.log('clear cache skip: ' + e.message) }
await page.goto('http://127.0.0.1:8090/index.html?cb=' + Date.now() + '#/panelx/list/MOBILE_MIX_SCAN', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

// 展开「已完成」组
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const head = [...document.querySelectorAll('.mm-grp-head')].find((el) => txt(el).includes('已完成'))
  if (head) head.click()
})
await page.waitForTimeout(1200)

const rows = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return [...document.querySelectorAll('.mm-doc.is-done')].map((el) => ({
    no: txt(el.querySelector('.mm-doc-no')),
    hasReprint: !!el.querySelector('.mm-reprint'),
    l5: txt(el.querySelector('.mm-doc-l5') || {}),
  }))
})
console.log('已完成行: ' + JSON.stringify(rows, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r60-list-reprint.png' })

// 桩:window.print 不弹真对话框,只记一次调用 + 抓打印层 HTML
await page.evaluate(() => {
  window.__printCalls = 0
  window.__printHtml = ''
  window.print = () => {
    window.__printCalls += 1
    const layer = document.getElementById('yj-print-layer') || document.querySelector('[class*="print-layer"]')
    window.__printHtml = layer ? layer.innerHTML : ''
  }
})

// 找一张有件的单(先看第一张:PL2611180001 没有件)
const target = rows[0]?.no || ''
const clicked = await page.evaluate((no) => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const row = [...document.querySelectorAll('.mm-doc.is-done')].find((el) => txt(el.querySelector('.mm-doc-no')) === no)
  const btn = row && row.querySelector('.mm-reprint')
  if (btn) { btn.click(); return true }
  return false
}, target)
await page.waitForTimeout(2500)
const noPiece = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const msg = [...document.querySelectorAll('.el-message, .mm-ok, .mm-err')].map(txt).filter(Boolean)
  return { msg, printCalls: window.__printCalls || 0 }
})
console.log('无件单据(' + target + '): ' + JSON.stringify({ clicked, noPiece }, null, 2))
