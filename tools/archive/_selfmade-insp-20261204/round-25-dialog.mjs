const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const dlg = document.querySelector('.el-dialog, .el-message-box')
  if (!dlg) return { error: 'no dialog' }
  return {
    text: (dlg.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
    inputs: [...dlg.querySelectorAll('input')].map((i) => ({ type: i.type, ph: i.placeholder, cls: i.className })),
    buttons: [...dlg.querySelectorAll('button')].map((b) => (b.textContent || '').trim()),
  }
})
console.log(JSON.stringify(info, null, 2))
