const task = await useTaskSpace('supplier-print-over-ratio-internal-20261215')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(5000)
const info = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-table__body-wrapper tbody tr')]
  return {
    hash: location.hash,
    title: document.title,
    rowCount: rows.length,
    rows: rows.slice(0, 8).map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()),
    buttons: [...document.querySelectorAll('.tools button, .tools .tb-main, .tools .tb-caret, .tools .toolbar-query-btn')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 30),
    chips: [...document.querySelectorAll('.tools .doc-chip, .tools .doc-status')].map((x) => (x.textContent || '').trim()),
    inputs: [...document.querySelectorAll('.tools input, .fields input')].slice(0, 10).map((i) => ({ value: i.value, placeholder: i.placeholder, cls: i.className })),
  }
})
console.log(JSON.stringify(info, null, 2))
