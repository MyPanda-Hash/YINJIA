const task = await useTaskSpace('selfmade-hash-20261217-01')
const page = task.page('p1')
// 仅在本轮验证页截住系统打印，检查应用递交的出纸层，不向设备发送作业。
await page.evaluate(() => {
  window.print = () => { document.querySelector('#yj-print-host').dataset.printCalled = 'yes' }
})
await page.click('.sm-print-dialog button.el-button--primary')
await page.waitForSelector('#yj-print-host[data-print-called=yes] .sm-sheet img', {state:'attached', timeout:5000})
await page.cdp('Emulation.setEmulatedMedia', {media:'print'})
const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', {windowId, bounds:{windowState:'normal'}})

const data = await page.evaluate(() => {
  const host = document.querySelector('#yj-print-host')
  const img = host.querySelector('.sm-label img')
  return { values: [...host.querySelectorAll('.sm-value')].map(s=>s.textContent),
    count:host.querySelectorAll('.sm-sheet').length, sameImage:img.src===document.querySelector('.sm-preview img').src,
    imageSize:img.naturalWidth, src:img.src }
})
const {src, ...report} = data
console.log(report)
if (report.values.join('/') !== '破碎料2#/260925/800 kg' || report.count !== 1 || !report.sameImage || !report.imageSize) throw Error('打印层未通过')
const {writeFile} = await import('node:fs/promises')
await writeFile('D:/workspace/yinjia/_scratch/ego-selfmade-hash-20261217-01/qr.png', Buffer.from(src.split(',')[1], 'base64'))
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-selfmade-hash-20261217-01/print.png'})
await page.cdp('Emulation.setEmulatedMedia', {media:'screen'})
await page.evaluate(()=> window.dispatchEvent(new Event('afterprint')))
