const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
const before = await page.evaluate(() => {
  const ta = document.querySelector('.q-checks-note textarea')
  const sec = document.querySelectorAll('.q-section')[3]
  const r = sec.getBoundingClientRect()
  return { found: !!ta, secW: Math.round(r.width), secX: Math.round(r.x), taW: ta ? Math.round(ta.getBoundingClientRect().width) : null }
})
console.log('before', JSON.stringify(before))
await page.click('.q-checks-note textarea', { label: '点击补充说明' })
await page.keyboard.type('测试：任意意见内容', { delay: 20 })
await page.waitForTimeout(800)
const after = await page.evaluate(() => {
  const ta = document.querySelector('.q-checks-note textarea')
  return { value: ta.value, html: ta.closest('.q-checks-note') ? ta.closest('.q-checks-note').outerHTML.slice(0, 300) : '' }
})
console.log('after', JSON.stringify(after))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-note-20261204/round-03.png' })
await page.reload()
await page.waitForTimeout(4000)
