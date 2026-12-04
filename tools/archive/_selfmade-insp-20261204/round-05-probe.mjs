const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const sheet = document.querySelector('.qc-rec-sheet')
  if (!sheet) return { error: 'no sheet' }
  const rows = [...sheet.querySelectorAll('.qr-table tbody tr')].map((tr, i) => ({
    i,
    text: (tr.innerText || '').replace(/\s+/g, ' ').slice(0, 220),
    inputs: [...tr.querySelectorAll('input')].map((x) => ({ v: x.value, ph: x.placeholder })),
    sels: [...tr.querySelectorAll('.el-select')].map((x) => (x.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60)),
  }))
  const foot = [...sheet.querySelectorAll('.qr-foot-table tr')].map((tr, i) => ({
    i,
    text: (tr.innerText || '').replace(/\s+/g, ' ').slice(0, 220),
    sels: [...tr.querySelectorAll('.el-select')].map((x) => (x.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60)),
  }))
  const allSelects = [...sheet.querySelectorAll('.el-select')].map((x, i) => ({
    i,
    text: (x.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    cls: x.className,
    parentText: (x.closest('td,th,div')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 100),
  }))
  return { rows, foot, allSelects }
})
console.log(JSON.stringify(info, null, 2))
