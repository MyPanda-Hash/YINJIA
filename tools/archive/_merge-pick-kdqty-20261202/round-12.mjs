// round-12:跳到最后一页(最老的单:那时还没回填金蝶执行量)找「灰斜体 + *」的退回行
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
  await sleep(2500)
})

async function jump(p) {
  await page.evaluate(async (page_) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
    const input = document.querySelector('.el-dialog .el-pagination__jump input')
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(input, String(page_))
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', keyCode: 13, bubbles: true }))
    await sleep(3500)
  }, p)
}

async function scan() {
  return page.evaluate(() => {
    const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    const box = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('选择采购订单'))
    const rows = []
    for (const tr of box.querySelectorAll('.el-table__body tbody tr')) {
      const span = [...tr.querySelectorAll('td span')].find((s) => s.hasAttribute('title'))
      if (!span) continue
      const vals = [...tr.querySelectorAll('td')].map(txt)
      rows.push({ vals, kd: (span.textContent || '').trim(), cls: span.className, title: span.getAttribute('title') })
    }
    return { sum: txt(box.querySelector('.mpd-sum') || {}), active: txt(box.querySelector('.el-pager .is-active') || {}), rows }
  })
}

const hits = []
for (const p of [124, 120, 110, 100]) {
  await jump(p)
  const d = await scan()
  const fb = d.rows.filter((r) => r.cls.includes('mpd-kd-fallback'))
  console.log(`page ${p}: active=${d.active} rows=${d.rows.length} fallback=${fb.length} sum=${d.sum}`)
  if (fb.length) {
    console.log(JSON.stringify(fb.slice(0, 3), null, 2))
    hits.push(p)
    try {
      const w = await page.cdp('Browser.getWindowForTarget', {})
      if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
      await page.waitForTimeout(300)
    } catch (e) { console.log('restore skip: ' + e.message) }
    await page.screenshot({ path: `C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-12-p${p}.png` })
    break
  }
}
console.log('pages with fallback: ' + JSON.stringify(hits))
