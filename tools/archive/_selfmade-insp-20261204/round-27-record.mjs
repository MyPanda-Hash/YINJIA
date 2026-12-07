const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(4000)
const st = await page.evaluate(() => {
  const sheet = document.querySelector('.qc-rec-sheet')
  return {
    url: location.href,
    head: sheet ? [...sheet.querySelectorAll('.qr-head-table tr')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()) : [],
    links: [...document.querySelectorAll('.qr-doclinks .qr-doclink-in')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
  }
})
console.log(JSON.stringify(st, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-27-record-fixed.png', fullPage: false })
