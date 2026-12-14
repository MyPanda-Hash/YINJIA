const task = await useTaskSpace('qc-tci-code-20261214')
const page = task.page('p1')
await page.click('text="«"')
await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-10-0004')
await page.waitForFunction(()=>document.querySelector('.q-vrows')?.innerText.includes('JYSJ-2026-10-0105'),undefined,{timeout:5000}).catch(()=>{})
const { windowId } = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', {windowId, bounds:{windowState:'normal'}})
const read = () => page.evaluate(()=>Array.from(document.querySelectorAll('.q-vrows .q-pair')).slice(2,8).map(p=>{
 const v=p.querySelector('.q-value'), b=p.getBoundingClientRect()
 return [p.querySelector('.q-label').textContent,v.querySelector('input,textarea')?.value ?? v.innerText,b.x,b.y,b.width]
}))
console.log(await read())
console.log((await page.snapshot()).split('\n').filter(l=>/JYSJ-|TCI-|«|»/.test(l)).slice(-8))
