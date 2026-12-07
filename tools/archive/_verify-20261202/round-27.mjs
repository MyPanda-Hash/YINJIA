const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn')].find(x => (x.textContent||'').trim() === '新增')
  if (b) b.click()
})
await page.waitForTimeout(3000)
console.log(JSON.stringify(await page.evaluate(() => ({
  side: [...document.querySelectorAll('.as-side-btn')].map(b => (b.textContent||'').replace(/\s+/g,' ').trim()).filter(Boolean),
  toasts: [...document.querySelectorAll('.el-message__content')].map(e => (e.textContent||'').trim()).slice(-3),
  body: (document.body.textContent||'').replace(/\s+/g,' ').trim().slice(-500),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-27-rd-new.png' })
