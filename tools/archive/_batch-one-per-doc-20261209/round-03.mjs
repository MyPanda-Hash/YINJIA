// round-03:点「打印 ▼」→「打印材料码」→ 读弹窗:批次号输入框值 / 行上号 / 提示
const task = await taskSpace('po-label-batch-one-20261209')
const page = task.page('p1')

await page.waitForTimeout(500)

// ① 展开「打印」下拉
const opened = await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')]
  const g = groups.find((el) => (el.textContent || '').trim().startsWith('打印'))
  if (!g) return 'no-print-group'
  const caret = g.querySelector('.tb-caret')
  if (caret) { caret.click(); return 'caret-clicked' }
  const main = g.querySelector('.tb-main')
  if (main) { main.click(); return 'main-clicked' }
  return 'no-caret'
})
console.log('open print group: ' + opened)
await page.waitForTimeout(900)

const items = await page.evaluate(() => [...document.querySelectorAll('.tb-menu .ctx-item')].map((e) => (e.textContent || '').trim()))
console.log('menu items: ' + JSON.stringify(items))

const clicked = await page.evaluate(() => {
  const it = [...document.querySelectorAll('.tb-menu .ctx-item')].find((x) => (x.textContent || '').trim() === '打印材料码')
  if (it) it.click()
  return !!it
})
console.log('click 打印材料码: ' + clicked)
await page.waitForTimeout(5000)

const dlg = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => /打印材料码/.test(x.textContent || ''))
  if (!d) return { open: false, dialogs: [...document.querySelectorAll('.el-dialog')].map((x) => (x.textContent || '').trim().slice(0, 30)) }
  const inp = d.querySelector('.mlq-batch-inp input')
  const heads = [...d.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim())
  const rows = [...d.querySelectorAll('tbody tr')].slice(0, 4).map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => {
      const input = td.querySelector('input')
      return (input ? 'IN:' + (input.value || '') : (td.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 22)
    }))
  return {
    open: true,
    title: (d.querySelector('.el-dialog__title')?.textContent || '').trim(),
    barText: (d.querySelector('.mlq-bar')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 300),
    batchInput: inp ? { value: inp.value, readonly: inp.readOnly, disabled: inp.disabled } : null,
    inputCountInBar: d.querySelectorAll('.mlq-bar input').length,
    heads,
    rows,
    hint: (d.querySelector('.mlq-batch-hint')?.textContent || '').trim(),
    batchColIdx: heads.findIndex((h) => h === '批次号'),
  }
})
console.log('DIALOG ' + JSON.stringify(dlg, null, 1))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/po-label-batch-one-20261209/round-03.png' })
