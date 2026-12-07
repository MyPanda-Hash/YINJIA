const task = await taskSpace('verify-20261202')
const page = task.page('p1')
for (let i = 0; i < 3; i++) {
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.el-message-box__btns button')].find(x => (x.textContent||'').trim() === '去填写' && x.offsetParent !== null)
    if (b) b.click()
  })
  await page.waitForTimeout(300)
}
await page.waitForTimeout(600)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('span.qr-band-act, button')].find(x => (x.textContent||'').includes('带入检验项目'))
  if (b) b.click()
})
await page.waitForTimeout(2000)
console.log(JSON.stringify(await page.evaluate(() => ({
  dialogs: [...document.querySelectorAll('.el-message-box, .el-dialog')].filter(d => d.offsetParent !== null).map(d => (d.textContent||'').replace(/\s+/g,' ').trim().slice(0,150)),
  rows: document.querySelectorAll('.qr-sheet tbody tr, .qr-band tbody tr').length,
  body: (document.body.textContent||'').replace(/\s+/g,' ').trim().slice(-300),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-23-items-loaded.png' })
