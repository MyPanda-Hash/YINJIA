// round-09: 查询弹窗字段区结构（.query-dialog-fields）
const task = await taskSpace('selfcat-selreclist-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG', { timeout: 60000 })
await page.waitForTimeout(4500)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find((x) => (x.textContent || '').trim() === '查询定位')
  if (b) b.click()
})
await page.waitForTimeout(1200)
const st = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => x.offsetParent !== null)
  const f = d && d.querySelector('.query-dialog-fields')
  return {
    text: f ? f.innerText.replace(/\s+/g, ' ').slice(0, 500) : '',
    inputs: f ? [...f.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, type: i.type, cls: i.className })) : [],
    labels: f ? [...f.querySelectorAll('label, .qdf-label, .field-label')].map((l) => (l.innerText || '').trim()) : [],
    html: f ? f.innerHTML.slice(0, 1800) : '',
  }
})
out(st)
task.finish({ keep: [] })
