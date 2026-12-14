const task = await useTaskSpace('qc-tci-code-20261214')
const page = task.page('p1')
await page.click('text="«"')
await page.waitForFunction(()=>document.querySelector('.q-vrows')?.clientWidth>700)
const { windowId } = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', {windowId, bounds:{windowState:'normal'}})
const read = () => page.evaluate(()=>Array.from(document.querySelectorAll('.q-vrows .q-pair')).slice(2,8).map(p=>{
 const v=p.querySelector('.q-value'), b=p.getBoundingClientRect()
 return [p.querySelector('.q-label').textContent,v.querySelector('input,textarea')?.value ?? v.innerText,b.x,b.y,b.width]
}))
console.log(await read())
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-tci-20261214/readonly.png'})
console.log(await page.evaluate(()=>{
 const [product,spec,code,qty]=[...document.querySelectorAll('.q-vrows .q-pair')].slice(2,6)
 const el=spec.querySelector('.q-ro')
 const original=el.textContent
 try {
   el.textContent='蓝色大咖（超棉+丝印）'.repeat(12)
   const box=e=>e.getBoundingClientRect()
   if (box(el).bottom>box(qty).top || box(el).right>box(code).left || Math.abs(box(product).left-box(code).left)>1 || box(code).top!==box(spec).top || code.querySelector('.q-ro').innerText!=='YJ-YKRS-015') throw Error('layout or value mismatch')
   return {height:box(el).height, nextRow:box(qty).top, bottom:box(el).bottom, code:code.innerText}
 }finally{el.textContent=original}
}))
