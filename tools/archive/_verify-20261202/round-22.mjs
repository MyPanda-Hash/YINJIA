const task = await taskSpace('verify-20261202')
const page = task.page('p1')
for (let i = 0; i < 5; i++) {
  await page.evaluate(() => {
    const cands = [...document.querySelectorAll('.el-message-box__btns button, .el-dialog__footer button')]
    const b = cands.find(x => (x.textContent||'').trim() === '取消' && x.offsetParent !== null)
    if (b) b.click()
  })
  await page.waitForTimeout(300)
}
await page.keyboard.press('Escape').catch(() => {})
await page.waitForTimeout(800)
console.log(JSON.stringify(await page.evaluate(() => ({
  dialogs: [...document.querySelectorAll('.el-message-box, .el-dialog')].filter(d => d.offsetParent !== null).map(d => (d.textContent||'').replace(/\s+/g,' ').trim().slice(0,120)),
  sheetButtons: [...document.querySelectorAll('.qr-sheet button, .qr-tools span, .qr-tools button, .qr-add')].map(b => (b.textContent||'').replace(/\s+/g,' ').trim()).filter(Boolean).slice(0,20),
  allHits: [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && (e.textContent||'').includes('带入检验项目')).map(e => ({ tag: e.tagName, cls: String(e.className).slice(0,60), text: (e.textContent||'').trim() })).slice(0,5),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-22-clean.png' })
