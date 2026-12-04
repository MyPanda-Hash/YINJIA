/**
 * round-06 —— 账套切换确认框(输入密码 → 切换并重新登录)→ 混料记录选单。
 */
const task = await taskSpace('mix-record-print-20261207')
const page = task.page('p1')
await page.waitForTimeout(800)

// ① 若切换账套确认框还在:填密码 → 切换并重新登录
const needPwd = await page.evaluate(() => !!document.querySelector('input[placeholder*="账套"]'))
if (needPwd) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const pwd = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('账套'))
    if (pwd) setVal(pwd, '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('切换并重新登录'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(6000)
}
console.log('after switch-confirm:', JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  header: (document.querySelector('header') || document.body).innerText.replace(/\s+/g, ' ').slice(0, 40),
  needLogin: !!document.querySelector('input[placeholder*="密码"]'),
}))))

await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

const listInfo = await page.evaluate(() => ({
  docs: [...document.querySelectorAll('.mr-doc-no')].map((e) => e.textContent.trim()).slice(0, 8),
  total: (document.querySelector('.mr-side-count') || {}).textContent,
  needLogin: !!document.querySelector('input[placeholder*="密码"]'),
}))
console.log('list:', JSON.stringify(listInfo))

if (!listInfo.docs.length) {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '查询')
    if (btn) btn.click()
  })
  await page.waitForTimeout(3000)
  console.log('retry list:', JSON.stringify(await page.evaluate(() => ({
    docs: [...document.querySelectorAll('.mr-doc-no')].map((e) => e.textContent.trim()).slice(0, 8),
  }))))
}

await page.evaluate(() => { const f = document.querySelector('.mr-doc'); if (f) f.click() })
await page.waitForTimeout(4000)
console.log('sheet:', JSON.stringify(await page.evaluate(() => ({
  picked: !!document.querySelector('.mr-doc.is-active'),
  toolbar: (document.querySelector('.mr-controls') || {}).innerText,
  title: (document.querySelector('.mr-paper-title') || {}).textContent,
  rows: document.querySelectorAll('.mr-sheet tbody tr').length,
  printBtnDisabled: (() => { const b = [...document.querySelectorAll('.mr-controls button')].find((x) => (x.textContent || '').includes('打印')); return b ? b.disabled : null })(),
}))))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-print-20261207/round-06.png' })
