const name='pick-main-material-20261104-batch-release-173'
const task=await createTaskSpace(name)
const page=task.page('p1')
await page.goto('http://36.140.66.163:8090/?release=06e8591f08',{timeout:30000})
await page.waitForFunction(()=>!!document.querySelector('#app')?.innerText.trim(),undefined,{timeout:30000})
const state=await page.evaluate(()=>({
  entry:[...document.scripts].map(s=>s.getAttribute('src')).find(p=>p?.includes('assets/index-')),
  login:document.querySelectorAll('input[type=password]').length,
  rendered:!!document.querySelector('#app')?.innerText.trim()
}))
console.log(state)
if (!state.rendered || !state.entry?.endsWith('index-Bp5HiMaL.js')) throw Error('unexpected version')
if (state.login===1) {
  const w=await page.cdp('Browser.getWindowForTarget',{})
  await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
  await page.evaluate(async()=>{
    const style=document.createElement('style')
    style.textContent='input {visibility:hidden !important}'
    document.head.append(style)
    await document.fonts.ready
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  })
  await page.screenshot({path:new URL('login-masked.png',import.meta.url).pathname.slice(1)})
}
