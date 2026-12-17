const task = await useTaskSpace('shipnote-print-20261217')
const page = task.page('p1')
await page.mouse.click(885, 212, { label: '点击出货单' })
await page.waitForTimeout(1500)
const dlg = await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog')].find((el) => (el.innerText || '').includes('出货单'))
  if (!d) return { found: false, body: document.body.innerText.slice(0, 500) }
  return {
    found: true,
    title: (d.querySelector('.el-dialog__title')?.innerText || '').trim(),
    text: (d.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 600),
    selects: [...d.querySelectorAll('.el-select')].map((s) => (s.innerText || '').replace(/\s+/g, ' ').trim()),
    radios: [...d.querySelectorAll('.el-radio-button')].map((r) => ({ text: (r.innerText || '').trim(), cls: r.className })),
  }
})
console.log(JSON.stringify(dlg, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/shipnote-print-20261217/round-05-dialog.png' })
