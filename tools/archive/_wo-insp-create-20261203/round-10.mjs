const task = await taskSpace('wo-insp-create-20261203')
const page = task.page('p1')
const info = await page.evaluate(() => {
  const blocks = [...document.querySelectorAll('.wb-trace-block')]
  const qc = blocks.find((b) => (b.textContent || '').includes('质检数据'))
  if (!qc) return { found: false, blocks: blocks.map((b) => (b.textContent || '').replace(/\s+/g, ' ').slice(0, 60)) }
  qc.scrollIntoView({ block: 'center' })
  return { found: true, text: (qc.textContent || '').replace(/\s+/g, ' ').slice(0, 900) }
})
console.log(JSON.stringify(info, null, 2))
await page.waitForTimeout(800)
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-wo-insp-create-20261203/r10-trace-qc.png' })
