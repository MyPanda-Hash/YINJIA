const task=await useTaskSpace('pick-main-material-20261104-batch-release-173')
const page=task.page('p1')
const login=await page.evaluate(()=>({title:document.title,fields:document.querySelectorAll('input').length,pass:document.querySelectorAll('input[type=password]').length,loaded:!!document.querySelector('#app')?.innerText.trim()}))
console.log(login)
if(login.title.startsWith('登录') && login.fields>0){
  const w=await page.cdp('Browser.getWindowForTarget',{})
  await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
  await page.evaluate(async()=>{
    const style=document.createElement('style')
    style.textContent='input {visibility:hidden !important}'
    document.head.append(style)
    await document.fonts.ready
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
  })
  await page.screenshot({path:new URL('login-masked.png',import.meta.url).pathname.slice(1)})
}
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('button')&&l.includes('登')).slice(0,2))
