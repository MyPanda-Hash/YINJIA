const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/rd/selfmadeEntry', { timeout: 60000 })
await page.waitForTimeout(3000)
await page.fill('input[placeholder="如 BK1-D/10"]', '八水合氧氯化锆')
await page.fill('input[placeholder="如 261025"]', '261204')
await page.waitForTimeout(300)
await page.click('loc=role:button[name="保存"]')
await page.waitForTimeout(4000)
const state = await page.evaluate(() => {
  const inputs = [...document.querySelectorAll('input')]
  const no = inputs.find((i) => (i.placeholder || '') === '单据编号')
  return {
    url: location.href,
    docNo: no ? no.value : '',
    bodyTail: (document.body.innerText || '').slice(-500),
  }
})
console.log(JSON.stringify(state, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-02-saved.png', fullPage: false })
console.log(await page.snapshot())
