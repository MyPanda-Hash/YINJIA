const task = await taskSpace('yinjia-prod-approval-fix-20261209')
const page = task.page('p1')
await page.waitForTimeout(1000)
console.log(JSON.stringify(await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  return {
    url: location.href,
    text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 700),
    buttons: btns.slice(0, 60),
  }
}), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/yinjia-prod-approval-fix-20261209/round-05.png' })
