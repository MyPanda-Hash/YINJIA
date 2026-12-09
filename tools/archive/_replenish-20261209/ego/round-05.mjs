// round-05:重试结案原单(等 MessageBox 真正出现,按主按钮点击),读请求结果
const task = await taskSpace('replenish-wo-20261209')
const page = task.page('p1')
await page.waitForTimeout(500)
await page.evaluate(() => window.scrollTo(0, 0))

// 清残留勾选
await page.evaluate(() => {
  document.querySelectorAll('.el-table__body .el-checkbox.is-checked').forEach((c) => c.click())
})
await page.waitForTimeout(500)
// 勾第二行(原单 0017)
await page.evaluate(() => {
  const trs = [...document.querySelectorAll('.wol-table .el-table__body tr')]
  trs[1]?.click()
})
await page.waitForTimeout(500)

// 拦截 fetch,确认请求真的发出并记录结果
await page.evaluate(() => {
  window.__replCalls = []
  const of = window.fetch
  window.fetch = async (...args) => {
    const url = String(args[0] && args[0].url ? args[0].url : args[0])
    if (url.includes('/workOrderList/close')) {
      const res = await of(...args)
      const clone = res.clone()
      let body = ''
      try { body = await clone.text() } catch {}
      window.__replCalls.push({ url, status: res.status, body: body.slice(0, 200) })
      return res
    }
    return of(...args)
  }
})

await page.evaluate(() => {
  const b = [...document.querySelectorAll('.wol-btns button')].find((x) => (x.textContent || '').trim() === '结案')
  b?.click()
})
await page.waitForTimeout(1200)

const boxText = await page.evaluate(() => {
  const box = [...document.querySelectorAll('.el-message-box')].find((b) => b.offsetParent !== null)
  return box ? (box.textContent || '').replace(/\s+/g, ' ').trim() : ''
})
const clicked = await page.evaluate(() => {
  const box = [...document.querySelectorAll('.el-message-box')].find((b) => b.offsetParent !== null)
  if (!box) return false
  const btn = box.querySelector('.el-message-box__btns .el-button--primary')
  if (!btn) return false
  btn.click()
  return true
})
await page.waitForTimeout(3000)

const after = await page.evaluate(() => {
  const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    calls: window.__replCalls,
    msgs: [...document.querySelectorAll('.el-message')].map(txt),
    row2: txt([...document.querySelectorAll('.wol-table .el-table__body tr')][1]).slice(0, 200),
  }
})
console.log(JSON.stringify({ boxText, clicked, after }, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_replenish-20261209/ego/round-05-close.png' })
