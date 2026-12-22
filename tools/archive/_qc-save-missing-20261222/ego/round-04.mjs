const task = await useTaskSpace('qc-save-missing-20261222')
const page = task.page('p1')
console.log(await page.evaluate(() => ({
  body: document.body.innerText.replace(/\s+/g, ' ').slice(0, 1200),
  mainCls: [...document.querySelectorAll('main, .panelx-list, .approval-layout, .el-main')].map(e => e.className).slice(0, 10),
  btnsHtml: [...document.querySelectorAll('.el-button, .tool-btn, .ops button, .right-rail button, .approval-rail button')].map(b => (b.innerText || '').trim()).filter(Boolean).slice(0, 40),
})))
