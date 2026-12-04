const task = await taskSpace('repro-qcinsp-empty-20261205')
const page = task.page('p1')
// 进入删除模式后截图,看复选框出现在哪
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const btn = [...document.querySelectorAll('button, .as-side-btn, .px-btn, span')]
    .filter((b) => txt(b) === '删除' && b.offsetParent !== null)[0]
  if (btn) btn.click()
})
await page.waitForTimeout(1500)
const boxes = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return [...document.querySelectorAll('.el-checkbox')].map((cb, i) => {
    const r = cb.getBoundingClientRect()
    return {
      i,
      x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width),
      visible: r.width > 0 && r.height > 0,
      rowText: cb.closest('tr') ? txt(cb.closest('tr')).slice(0, 60) : '',
      tableIndex: [...document.querySelectorAll('table')].indexOf(cb.closest('table')),
    }
  })
})
console.log(JSON.stringify({ inDeleteMode: await page.evaluate(() => document.body.innerText.includes('删除模式')), boxes }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/repro-qcinsp-empty-20261205/round-06-delmode.png' })
