const task = await useTaskSpace('selfmade-hash-20261217-01')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/rd/selfmadeEntry', {timeout:30000})
await page.waitForSelector('.sme-page input[placeholder="如 BK1-D/10"]')
console.log((await page.snapshot()).slice(-300))
await page.fill('input[placeholder="如 BK1-D/10"]', '破碎料2#')
await page.fill('input[placeholder="如 261025"]', '260925')
await page.click('loc=role:button[name="打印标识卡"]')
await page.waitForSelector('.sm-print-dialog input')
await page.click('text="75 × 100 mm"')
await page.fill('.sm-print-dialog input[placeholder="如 25.5"]', '800')
await page.waitForFunction(() => document.querySelector('.sm-preview.portrait img')?.naturalWidth > 0, undefined, {timeout:5000})
console.log(await page.evaluate(() => {
  const d = document.querySelector('.sm-print-dialog')
  return { weight: d.querySelector('.sm-weight input').value, values: [...d.querySelectorAll('strong')].map(s=>s.textContent),
    warning: d.querySelector('.sm-error')?.textContent, qr: d.querySelector('.sm-code')?.textContent,
    disabled: d.querySelector('button.el-button--primary').disabled }
}))
console.log((await page.snapshot()).slice(-800))
const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', {windowId, bounds:{windowState:'normal'}})
await page.waitForFunction(() => !document.querySelector('.sm-print-dialog').getAnimations({subtree:true}).some(a=>a.playState==='running'&&a.effect.getTiming().iterations!==Infinity), undefined, {timeout:3000})
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-selfmade-hash-20261217-01/preview.png'})
