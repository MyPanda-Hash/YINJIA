const task = await useTaskSpace('selfmade-print-20261216-01')
const page = task.page('p1')
async function snap(name) {
  const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
  await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
  const {fileURLToPath}=await import('node:url')
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',import.meta.url))})
}
await page.fill('input[placeholder="如 BK1-D/10"]','BK1-D/10')
await page.fill('input[placeholder="如 261025"]','261216')
await page.click('text=新增子批次')
console.log(await page.evaluate(()=>[...document.querySelectorAll('.sme-table th')].map(h=>[h.innerText,h.offsetWidth])))
await snap('entry-final')
await page.click('loc=role:button[name="打印标识卡"]')
await page.waitForSelector('.sm-weight input')
await page.fill('.sm-weight input','25.5')
await page.waitForSelector('.sm-preview img')
await page.waitForFunction(()=>document.activeElement===document.querySelector('.sm-weight input'))
for(const locale of ['en','ja','zh-CN']){
  console.log(await page.evaluate(async l=>{
    const {ensureLocalePack,i18n}=await import('/src/i18n/index.js')
    await ensureLocalePack(l)
    i18n.global.locale.value=l
    await new Promise(resolve=>requestAnimationFrame(resolve))
    return document.querySelector('.sm-print-dialog').innerText
  },locale))
  await snap('dialog-'+locale)
}
