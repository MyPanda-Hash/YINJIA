const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.click('.qr-doclinks .qr-doclink-in >> nth=0')
await page.waitForTimeout(3500)
const st = await page.evaluate(() => {
  const inputs = [...document.querySelectorAll('input')]
  const mat = inputs.find((i) => (i.placeholder || '') === '如 BK1-D/10')
  const bat = inputs.find((i) => (i.placeholder || '') === '如 261025')
  return {
    url: location.href,
    material: mat ? mat.value : '(no input)',
    mainBatch: bat ? bat.value : '',
    bodyHead: (document.body.innerText || '').slice(-400),
  }
})
console.log(JSON.stringify(st, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-15-source-link.png', fullPage: false })
