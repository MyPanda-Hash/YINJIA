const task = await useTaskSpace('qc-tci-code-20261214')
const page = task.page('p1')
const { windowId } = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', {windowId, bounds:{windowState:'normal'}})
const read = () => page.evaluate(()=>Array.from(document.querySelectorAll('.q-vrows .q-pair')).slice(2,8).map(p=>{
 const v=p.querySelector('.q-value'), b=p.getBoundingClientRect()
 return [p.querySelector('.q-label').textContent,v.querySelector('input,textarea')?.value ?? v.innerText,b.x,b.y,b.width]
}))
console.log(await read())
console.log((await page.snapshot()).split('\n').filter(l=>/TCI-|YJ-|语言|简体|English|中文|JYSJ-|工厂|MES·/.test(l)).slice(0,18))
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-tci-20261214/zh.png'})
