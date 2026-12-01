// round-16:关掉残留的弹窗 → 重新打开,确认默认(无关键字)第 1 页正常出数据
const task = await taskSpace('merge-pick-kdqty-20261202')
const page = task.page('p1')

// ① 先把可能残留的弹窗关掉(点「取消」)
const closed = await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const box = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('选择采购订单'))
  if (!box) return { had: false }
  const cancel = [...box.querySelectorAll('button')].find((b) => txt(b) === '取消')
  cancel?.click()
  await sleep(1200)
  return { had: true, stillOpen: !!document.querySelector('.el-dialog__body .mpd') }
})
console.log('close: ' + JSON.stringify(closed))

// ② 重新走一遍入口
await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const group = [...document.querySelectorAll('.tb-group')].find((g) => txt(g).startsWith('生单'))
  ;(group?.querySelector('.tb-caret') || group)?.click()
  await sleep(900)
  const mergeEl = [...document.querySelectorAll('body *')].find((el) => txt(el) === '合单生单')
  mergeEl?.click()
  await sleep(5000)
})

const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const box = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('选择采购订单'))
  if (!box) return { err: 'no dialog' }
  const headers = [...box.querySelectorAll('.el-table__header th')].map(txt)
  const rows = [...box.querySelectorAll('.el-table__body tbody tr')].slice(0, 3).map((tr) => ({
    vals: [...tr.querySelectorAll('td')].map(txt),
    cell: (() => {
      const s = [...tr.querySelectorAll('td span')].find((x) => x.hasAttribute('title'))
      return s ? { text: (s.textContent || '').trim(), cls: s.className, title: s.getAttribute('title') } : null
    })(),
  }))
  const headerTitle = box.querySelector('.el-table__header th span[title]')?.getAttribute('title') || ''
  return {
    sum: txt(box.querySelector('.mpd-sum') || {}),
    keyword: box.querySelector('input[placeholder*="关键字"]')?.value || '',
    headers,
    金蝶列头提示: headerTitle,
    rows,
  }
})
console.log(JSON.stringify(out, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-kdqty-20261202/round-16-default.png' })
console.log('shot saved')
