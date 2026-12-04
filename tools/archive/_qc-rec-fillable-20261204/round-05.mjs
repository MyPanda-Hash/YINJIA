// round-05: 打字 → 失焦 → 回看（值会不会被回滚），并抓控制台报错
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
const task = await taskSpace('selinsp-fill-20261204')
const page = task.page('p1')
const logs = []
try {
  page.on('console', (m) => logs.push((m.type ? m.type() : 'log') + ': ' + (m.text ? m.text() : m)))
  page.on('pageerror', (e) => logs.push('pageerror: ' + (e.message || e)))
} catch (e) { console.log('console hook skip', e.message) }

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(7000)

const SEL = '.qc-rec-sheet .qr-head-table tbody tr:nth-child(4) td:nth-child(2)'
const read = () => page.evaluate((sel) => {
  const td = document.querySelector(sel)
  const inp = td && td.querySelector('input')
  const s = document.querySelector('.qc-rec-sheet')
  const inst = s && s.__vueParentComponent
  return { inputVal: inp ? inp.value : null, model: inst ? inst.props.head['合格数量'] : null, headType: inst ? typeof inst.props.head['合格数量'] : null }
}, SEL)

console.log('A(load)', JSON.stringify(await read()))
await page.click(SEL, { timeout: 5000 })
await page.waitForTimeout(250)
await page.keyboard.type('90', { delay: 60 })
await page.waitForTimeout(300)
console.log('B(typed)', JSON.stringify(await read()))
// 失焦：点检验日期标题格
await page.click('.qc-rec-sheet .qr-head-table tbody tr:nth-child(3) th:nth-child(1)')
await page.waitForTimeout(500)
console.log('C(blur)', JSON.stringify(await read()))
// 再点回来
await page.click(SEL)
await page.waitForTimeout(400)
console.log('D(refocus)', JSON.stringify(await read()))
// 用 el-input 的 Enter/change 提交
await page.keyboard.press('Enter')
await page.waitForTimeout(400)
console.log('E(enter)', JSON.stringify(await read()))

console.log('LOGS', JSON.stringify(logs.slice(0, 30), null, 1))
