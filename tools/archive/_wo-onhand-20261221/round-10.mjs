const task = await useTaskSpace('wo-onhand-20261221-1453')
const page = task.page('p1')
if (!(await page.snapshot()).includes('YINJIA-MES·测试库')) throw Error('请选择测试账套')
const { readFile } = await import('node:fs/promises')
const guide = await readFile('D:/workspace/yinjia/.dsh/skills/ego-browser-default/SKILL.md', 'utf8')
const [, account, pwd] = guide.match(/账号 `([^`]+)` \/ `([^`]+)`/)
await page.fill('input[placeholder="请输入登录账号"]', account)
await page.fill('input[placeholder="请输入登录密码"]', pwd)
await page.click('loc=role:button[name="进入系统"]')
await page.waitForFunction(()=>!location.hash.includes('login'), undefined, {timeout:7500})
await page.goto(''+(await page.evaluate(()=>location.origin + location.pathname + location.search))+'#/prod/plan/woBomSheet')
await page.waitForFunction(() => document.querySelector('.wbs-table tbody tr') || location.hash.includes('login') || document.querySelector('.wbs-msg-err'), undefined, {timeout:12000}).catch(()=>{})
console.log(await page.evaluate(() => [location.hash,document.body.innerText.slice(0,90),document.querySelector('.wbs-card')?.innerText.slice(0,180)]))
console.log((await page.snapshot()).split('\n').filter(line=>/GD-2026-12-0007|语言|登录工厂|密码|账号|进入系统/.test(line)).slice(0,8))
if (await page.evaluate(()=>document.querySelector('.wbs-card')?.innerText.includes('GD-2026-12-0007'))) {
await page.evaluate(() => performance.setResourceTimingBufferSize(5000))
await page.click('text="GD-2026-12-0007"')
const ready = () => page.waitForFunction(() => {
  const rows = [...document.querySelectorAll('.order-bom-details .materials .stock')]
  return rows.length === 9 && rows.every(el => !['…','—'].includes(el.innerText.trim()))
}, undefined, {timeout:9000})
await ready()
const read = () => page.evaluate(() => ({
  columns: [...document.querySelectorAll('.materials thead')].map(el => [...el.querySelectorAll('th')].slice(0,3).map(th => th.innerText.trim())),
  rows: [...document.querySelectorAll('.materials tbody tr.el-table__row')].map(r => [r.cells[0].innerText,r.querySelector('.stock')?.innerText]),
  issue: document.querySelector('.order-bom-details .issue')?.innerText,
  requests: performance.getEntriesByType('resource').filter(e => e.name.includes('/scheduled/stock')).length
}))
const before = await read()
console.log(before)
console.log((await page.snapshot()).split('\n').filter(line => /刷新现存量|切换语言/.test(line)))
if (!before.columns.every(cols=>cols.join() === '物料编码,物料名称,现存量')) throw Error('现存量列位置异常')
await page.click('loc=role:button[name="刷新现存量"]')
await page.waitForFunction(n => performance.getEntriesByType('resource').filter(e=>e.name.includes('/scheduled/stock')).length > n, before.requests)
await ready()
const after = await read()
if (after.requests !== before.requests + 1 || JSON.stringify(before.rows) !== JSON.stringify(after.rows)) throw Error('核对刷新前后库存')
console.log('refresh',after.requests)
const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', {windowId, bounds:{windowState:'normal'}})
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-wo-onhand-20261221-1453/stock-8090.png'})
}
