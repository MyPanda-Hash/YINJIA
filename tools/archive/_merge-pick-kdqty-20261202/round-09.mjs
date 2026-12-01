// round-09:关键字搜老单(没有金蝶回传的行 ⇒ 灰斜体 剩余)与超收行(橙色),各截一张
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
  await sleep(1500)
})

async function restore() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(300)
  } catch (e) { console.log('restore skip: ' + e.message) }
}

async function search(kw) {
  await page.evaluate(async (k) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
    const input = document.querySelector('.el-dialog input[placeholder*="关键字"]')
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    setVal(input, k)
    const q = [...document.querySelectorAll('.el-dialog button')].find((b) => (b.textContent || '').includes('查询'))
    q?.click()
    await sleep(2500)
  }, kw)
}

async function scan() {
  return page.evaluate(() => {
    const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    const box = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('选择采购订单'))
    const out = []
    for (const tr of box.querySelectorAll('.el-table__body tbody tr')) {
      const span = [...tr.querySelectorAll('td span')].find((s) => s.hasAttribute('title'))
      if (!span) continue
      const vals = [...tr.querySelectorAll('td')].map(txt)
      const title = span.getAttribute('title')
      const m = title.match(/金蝶未入库 ([-\d.]+)/)
      out.push({
        kd: (span.textContent || '').trim(),
        cls: span.className,
        title,
        rowText: vals.join(' | ').slice(0, 90),
        kdFromTitle: m ? m[1] : null,
      })
    }
    return { rows: out, sum: txt(box.querySelector('.mpd-sum') || {}) }
  })
}

// ① 老单(没有金蝶回传执行量)⇒ 灰斜体 + 星号,值 = 本系统剩余
await search('YJ-202609')
const a = await scan()
console.log('fallback search rows=' + a.rows.length + ' sum=' + a.sum)
const fb = a.rows.filter((r) => r.cls.includes('mpd-kd-fallback'))
console.log('fallback cells=' + fb.length + '\n' + JSON.stringify(fb.slice(0, 5), null, 2))
await restore()
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-09-fallback.png' })

// ② 超收风险行(剩余 > 金蝶未入库)⇒ 橙色 + 提示
await search('YJ-AJ-032')
const b = await scan()
console.log('\nshort search rows=' + b.rows.length + ' sum=' + b.sum)
console.log(JSON.stringify(b.rows.slice(0, 6), null, 2))
await restore()
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-09-short.png' })
console.log('shots saved')
