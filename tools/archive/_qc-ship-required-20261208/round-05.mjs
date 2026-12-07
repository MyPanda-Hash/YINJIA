const task = await taskSpace(32)
const page = task.page('p1')
const out = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.qr-grid tbody tr')].map((tr) =>
    [...tr.children].map((td) => ({ cls: td.className, text: (td.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 30), selects: td.querySelectorAll('.el-select').length }))
  )
  const foot = [...document.querySelectorAll('.qr-foot-table tbody tr')].map((tr) =>
    [...tr.children].map((td) => ({ tag: td.tagName, text: (td.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 20), selects: td.querySelectorAll('.el-select').length }))
  )
  return { rows, foot, dialog: !!document.querySelector('.el-message-box') }
})
console.log(JSON.stringify(out, null, 2))
