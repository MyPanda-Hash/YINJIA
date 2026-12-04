/**
 * round-17 —— 收尾:确认页面无报错、按钮可用,然后释放 ego 会话。
 */
const task = await taskSpace('mix-record-print-20261207')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4500)
const state = await page.evaluate(() => ({
  hash: location.hash,
  docs: document.querySelectorAll('.mr-doc').length,
  printBtn: (() => {
    const b = [...document.querySelectorAll('.mr-controls button')].find((x) => (x.textContent || '').includes('打印'))
    return b ? { text: b.textContent.trim(), title: b.title, disabled: b.disabled } : null
  })(),
  legacyExport: document.body.innerText.includes('导出 Excel'),
}))
console.log('final:', JSON.stringify(state))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-print-20261207/round-17-final.png' })
await task.finish({ keep: [] })
