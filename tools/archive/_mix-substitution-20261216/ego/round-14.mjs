const task = await useTaskSpace("mix-substitution-20261216-01")
const page = task.page('p1')
const root = decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i,'')
const shot = async filename => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:root+filename+'.png'})
}
await page.click('loc=role:button[name="Switch language"]')
await page.click('loc=role:menuitem[name="日本語 (ja)"]')
await page.waitForFunction(()=>document.body.innerText.includes('代替可能な製品'),undefined,{timeout:8000})
console.log(await page.evaluate(()=>document.body.innerText.slice(-530)))
console.log((await page.snapshot()).split('\n').filter(x=>/言語|切换语言|Switch language/.test(x)).slice(0,6))
await shot('rule-ja')
