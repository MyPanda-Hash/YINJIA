// round-17: 提交后看纸面下半部分(部门意见只剩品质/研发 + 底部编制已落申请人)
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`
const sleep = (ms) => page.waitForTimeout(ms)

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-12-0001', { timeout: 45000 })
await sleep(11000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await sleep(500)
} catch (e) { console.log('restore skip: ' + e.message) }

// 滚到纸面下半部分
await page.evaluate(() => {
  const layout = document.querySelector('.approval-layout')
  const scroller = layout ? layout.closest('[class*="scroll"]') || layout.parentElement : null
  const box = document.querySelector('.approval-sheet')
  const scrollParent = (el) => {
    let cur = el && el.parentElement
    while (cur) {
      const st = getComputedStyle(cur)
      if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && cur.scrollHeight > cur.clientHeight + 10) return cur
      cur = cur.parentElement
    }
    return null
  }
  const sp = scrollParent(box) || scroller
  if (sp) sp.scrollTop = sp.scrollHeight
})
await sleep(1200)
console.log('LOWER:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const sheet = document.querySelector('.approval-sheet')
  return {
    depts: [...sheet.querySelectorAll('.q-dept-name')].map(txt),
    sections: [...sheet.querySelectorAll('.q-section-title')].map(txt),
    signRow: txt(sheet.querySelector('.q-signrow')),
    applicant: txt(sheet.querySelector('.q-signline')),
    hasSales: /销售部意见/.test(txt(sheet)),
    hasProdDev: /产品开发部意见/.test(txt(sheet)),
  }
}, null), null, 1))
await page.screenshot({ path: shot('round-17-lower.png') })
console.log('DONE')
