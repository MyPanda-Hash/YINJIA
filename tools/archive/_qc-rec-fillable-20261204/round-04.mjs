// round-04: 用真鼠标点三个数量格，看光标/焦点是否可见（录下聚焦后的局部截图 + 计算样式）
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
const task = await taskSpace('selinsp-fill-20261204')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(7000)

const SEL = '.qc-rec-sheet .qr-head-table tbody tr:nth-child(3) td:nth-child(4)'
const box = await page.evaluate((sel) => {
  const td = document.querySelector(sel)
  if (!td) return null
  const r = td.getBoundingClientRect()
  const inp = td.querySelector('input')
  const ir = inp ? inp.getBoundingClientRect() : null
  const cs = inp ? getComputedStyle(inp) : null
  return {
    td: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
    input: ir ? { x: Math.round(ir.x), y: Math.round(ir.y), w: Math.round(ir.width), h: Math.round(ir.height) } : null,
    style: cs ? { color: cs.color, height: cs.height, width: cs.width, fontSize: cs.fontSize, opacity: cs.opacity, caretColor: cs.caretColor } : null,
    value: inp ? inp.value : null,
  }
}, SEL)
console.log('BOX', JSON.stringify(box))

// 按真实坐标点：点格子的左中（用户会点的地方）
if (box) {
  const x = box.td.x + 20
  const y = box.td.y + Math.round(box.td.h / 2)
  await page.mouse.click(x, y)
  await page.waitForTimeout(400)
}
const focus = await page.evaluate(() => {
  const a = document.activeElement
  return { tag: a?.tagName, cls: a?.className, val: a?.value ?? null, selStart: a?.selectionStart ?? null }
})
console.log('FOCUS', JSON.stringify(focus))

// 聚焦后局部截图（看得到光标/光标位置）
const el = await page.$(SEL)
await el.screenshot({ path: OUT + '/round-04-cell-focus.png' }).catch((e) => console.log('cellshot fail', e.message))

// 打一个 5，立刻截图看字有没有出来
await page.keyboard.type('5', { delay: 80 })
await page.waitForTimeout(400)
const after = await page.evaluate((sel) => {
  const td = document.querySelector(sel)
  const inp = td && td.querySelector('input')
  return { inputVal: inp ? inp.value : null, head: (() => { const s = document.querySelector('.qc-rec-sheet'); const i = s && s.__vueParentComponent; return i ? i.props.head['送检数量'] : null })() }
}, SEL)
console.log('AFTER', JSON.stringify(after))
const el2 = await page.$(SEL)
await el2.screenshot({ path: OUT + '/round-04-cell-typed.png' }).catch(() => {})
console.log('DONE')
