const NAME = 'batch-ledger-deploy-20261218'
const task = await createTaskSpace(NAME)
const page = task.page('p1')
await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER?docNo=YJ-20261105-05', { timeout: 30000 })
await page.waitForTimeout(3500)
const state = await page.evaluate(() => ({
  hash: location.hash,
  title: document.title,
  inputs: [...document.querySelectorAll('input')].slice(0, 10).map((i) => i.placeholder || i.type),
  text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 1200),
}))
console.log(JSON.stringify(state, null, 2))
const shotDir = 'C:/Users/Lenovo/ego/batch-ledger-deploy-20261218'
await page.screenshot({ path: shotDir + '/round-01.png' })
