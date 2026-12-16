const task = await useTaskSpace("mix-substitution-20261216-01")
const page = task.page('p1')
const root = decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i,'')
const shot = async filename => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:root+filename+'.png'})
}
await page.goto('http://127.0.0.1:8191/#/panelx/list/MIX_SUBSTITUTE')
await page.waitForFunction(()=>document.body.innerText.includes('原物料编号'),undefined,{timeout:6000})
console.log((await page.snapshot()).split('\n').filter(s=>/成型配方物料替代表|新增数据|保存|工艺|替代|测试库|物料及价格|原物料|语言/.test(s)).join('\n'))
console.log(await page.evaluate(()=>document.body.innerText.slice(-500)))
