const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const sheet = document.querySelector('.qc-rec-sheet')
  if (!sheet) return { error: 'no sheet' }
  const head = [...sheet.querySelectorAll('.qr-head-table tr')].map((tr) => {
    const out = []
    for (const cell of tr.children) {
      const label = cell.classList.contains('qr-label') ? cell.textContent.trim() : ''
      const input = cell.querySelector('input')
      const txt = cell.querySelector('.el-select__placeholder')
      out.push({ label, tag: cell.className, value: input ? input.value : '', placeholder: input ? input.placeholder : '', sel: txt ? txt.textContent.trim() : '' })
    }
    return out
  })
  const rows = [...sheet.querySelectorAll('.qr-table tbody tr')].map((tr, i) => {
    const inputs = [...tr.querySelectorAll('input')].map((x) => ({ v: x.value, ph: x.placeholder, cls: x.className }))
    const sels = [...tr.querySelectorAll('.el-select__placeholder')].map((x) => x.textContent.trim())
    return { i, text: (tr.innerText || '').replace(/\s+/g, ' ').slice(0, 200), inputs, sels }
  })
  const foot = [...sheet.querySelectorAll('.qr-foot-table tr')].map((tr) => ({
    text: (tr.innerText || '').replace(/\s+/g, ' ').slice(0, 200),
    sels: [...tr.querySelectorAll('.el-select__placeholder')].map((x) => x.textContent.trim()),
  }))
  return { head, rows, foot }
})
console.log(JSON.stringify(info, null, 2))
