const task = await useTaskSpace('qc-save-missing-20261222')
const page = task.page('p1')
await page.evaluate(() => document.querySelector('.rs-conclusion')?.scrollIntoView({ block: 'center' }))
await page.waitForTimeout(500)
console.log(await page.evaluate(() => ({
  conclusion: document.querySelector('.rs-conclusion textarea')?.value ?? document.querySelector('.rs-conclusion')?.textContent,
})))
const path = await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-save-missing-20261222/round-08-conclusion.png' })
console.log('shot=' + path)
