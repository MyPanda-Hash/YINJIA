// round-70.mjs — 2026-12-07 三项验收:
//   ① 混料完成确认面板:列出未确认单 → 点确认 → 该单消失 + 库里 确认人 有值
//   ② 混料记录扫码:扫半成品码(物料编码|批次号|重量)→ 反查混料记录详情
//   ③ 标识卡版式:第一行混料编号、第二行工单号#行号(用桩拦 window.print 读 HTML)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
try { await page.cdp('Network.clearBrowserCache', {}) } catch (e) { console.log('clear cache skip: ' + e.message) }
await page.goto('http://127.0.0.1:8090/index.html?cb=' + Date.now() + '#/panelx/list/MOBILE_MIX_CONFIRM', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const before = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    title: txt(document.querySelector('.mc-title') || {}),
    count: document.querySelectorAll('.mc-doc').length,
    docs: [...document.querySelectorAll('.mc-doc')].map((el) => ({
      no: txt(el.querySelector('.mc-doc-no')), l4: txt(el.querySelector('.mc-doc-l4') || {}),
    })).slice(0, 6),
  }
})
console.log('确认面板(前): ' + JSON.stringify(before, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r70-confirm-list.png' })

// 确认第一条
const target = before.docs[0]?.no || ''
await page.evaluate((no) => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const row = [...document.querySelectorAll('.mc-doc')].find((el) => txt(el.querySelector('.mc-doc-no')) === no)
  const btn = row && [...row.querySelectorAll('button')].find((b) => txt(b) === '确认')
  if (btn) btn.click()
}, target)
await page.waitForTimeout(1200)
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const ok = [...document.querySelectorAll('.el-message-box__btns button')].find((b) => txt(b).includes('确定确认'))
  if (ok) ok.click()
})
await page.waitForTimeout(2500)
const after = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    count: document.querySelectorAll('.mc-doc').length,
    docs: [...document.querySelectorAll('.mc-doc .mc-doc-no')].map(txt),
    msg: [...document.querySelectorAll('.el-message, .mc-ok')].map(txt).filter(Boolean).slice(0, 3),
  }
})
console.log('确认后: ' + JSON.stringify({ target, after }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r70-confirm-done.png' })
