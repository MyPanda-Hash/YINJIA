const task = await useTaskSpace('qc-dept-sign-20261215')
const page = task.page('p1')
const info = await page.evaluate(() => ({
  hash: location.hash,
  body: document.body.innerText.slice(0, 1400),
  sideBtns: [...document.querySelectorAll('.as-side-btn')].map(b => (b.textContent || '').trim()),
  editableInputs: document.querySelectorAll('.approval-sheet input, .approval-sheet textarea').length,
  attachments: document.querySelectorAll('.as-attach-inline').length,
  activeTabs: [...document.querySelectorAll('.el-tabs__item.is-active, .el-tag')].map(e => (e.textContent || '').trim()).slice(0, 10),
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'D:/YINJIA-main/_scratch/ego-qc-dept-sign-20261215/round-15.png' })
