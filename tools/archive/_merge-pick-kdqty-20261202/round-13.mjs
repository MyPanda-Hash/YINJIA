// round-13:正式库 —— 默认页 + 文档里的老实例(YJ-20261014-03 行6 YJ-GL-008:数量5000/金蝶未入库4000)
const task = await taskSpace('merge-pick-kdqty-20261202')
const page = task.page('p1')
await page.evaluate(() => { location.hash = '#/panelx/list/PU_ORDER' })
await page.waitForTimeout(6000)

await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const group = [...document.querySelectorAll('.tb-group')].find((g) => txt(g).startsWith('生单'))
  ;(group?.querySelector('.tb-caret') || group)?.click()
  await sleep(900)
  const mergeEl = [...document.querySelectorAll('body *')].find((el) => txt(el) === '合单生单')
  mergeEl?.click()
  await sleep(3000)
})

async function restore() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(300)
  } catch (e) { console.log('restore skip: ' + e.message) }
}

async function scan() {
  return page.evaluate(() => {
    const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    const box = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('选择采购订单'))
    if (!box) return { err: 'no dialog' }
    const rows = []
    for (const tr of box.querySelectorAll('.el-table__body tbody tr')) {
      const span = [...tr.querySelectorAll('td span')].find((s) => s.hasAttribute('title'))
      if (!span) continue
      rows.push({
        vals: [...tr.querySelectorAll('td')].map(txt),
        kd: (span.textContent || '').trim(),
        cls: span.className,
        title: span.getAttribute('title'),
      })
    }
    return { sum: txt(box.querySelector('.mpd-sum') || {}), headers: [...box.querySelectorAll('.el-table__header th')].map(txt), rows }
  })
}

const p1 = await scan()
console.log('默认页: ' + p1.sum + ' 表头=' + JSON.stringify(p1.headers))
const done = p1.rows.filter((r) => r.vals.includes('已完成'))
const over = p1.rows.filter((r) => r.cls.includes('mpd-over'))
const fb = p1.rows.filter((r) => r.cls.includes('mpd-kd-fallback'))
console.log(`默认页: 行=${p1.rows.length} 已完成=${done.length} 橙色=${over.length} 灰退回=${fb.length}`)
console.log('已完成行样例: ' + JSON.stringify(done.slice(0, 2), null, 2))
console.log('橙色行样例: ' + JSON.stringify(over.slice(0, 2), null, 2))
await restore()
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-13-p1.png' })

// 搜 YJ-GL-008:文档里那条「数量 5000 / 金蝶未入库 4000」的实证行
await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const input = document.querySelector('.el-dialog input[placeholder*="关键字"]')
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(input, 'YJ-GL-008')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  ;[...document.querySelectorAll('.el-dialog button')].find((b) => (b.textContent || '').includes('查询'))?.click()
  await sleep(3500)
})
const p2 = await scan()
console.log('\n搜 YJ-GL-008: ' + p2.sum)
console.log(JSON.stringify(p2.rows.filter((r) => r.vals.some((v) => v === 'YJ-GL-008' || v.includes('YJ-20261014-03'))).slice(0, 6), null, 2))
await restore()
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-13-gl008.png' })
console.log('shots saved')
