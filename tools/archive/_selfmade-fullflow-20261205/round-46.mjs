// round-46: 入库单草稿 / 目录空态 / 明细表新行 / 弃审弹窗 / 弃审后
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
const dir = 'D:/workspace/yinjia/_scratch/ego-selfmade-fullflow-20261205/steps'

async function goto(url) {
  await page.goto(url, { timeout: 60000 })
  await page.waitForTimeout(4500)
}

// ⑫ 产成品入库单草稿
await goto('http://localhost:5173/#/panelx/list/FINISH_IN?docNo=FI-2026-12-0005')
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: dir + '/step-12-finish-in.png', fullPage: false })

// ⑬ 待检验目录：该行应消失
await goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG')
await page.screenshot({ path: dir + '/step-13-catalog-empty.png', fullPage: false })
out({ catalog: await page.evaluate(() => [...document.querySelectorAll('.catalog-sheet tbody tr')].map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim())) })

// ⑭ 检验数据记录明细表：新行
await goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC_DETAIL')
await page.screenshot({ path: dir + '/step-14-detail-list.png', fullPage: false })
out({ detailTop: await page.evaluate(() => [...document.querySelectorAll('.el-table__body-wrapper tbody tr')].slice(0, 2).map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 14))) })

// ⑮ 弃审弹窗
await goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0003')
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.as-side-btn, button')].find((x) => (x.textContent || '').trim() === '弃审')
  if (b) b.click()
})
await page.waitForTimeout(1600)
await page.screenshot({ path: dir + '/step-15-unaudit-confirm.png', fullPage: false })
out({ dialog: await page.evaluate(() => [...document.querySelectorAll('.el-message-box, .el-dialog')].filter((d) => d.offsetParent !== null).map((d) => (d.innerText || '').replace(/\s+/g, ' ').slice(0, 160))) })
await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-message-box, .el-dialog')].find((x) => x.offsetParent !== null)
  const b = [...d.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '确定')
  if (b) b.click()
})
await page.waitForTimeout(4000)

// ⑯ 弃审后：草稿 + 入库单号清空
await page.screenshot({ path: dir + '/step-16-unaudited.png', fullPage: false })
out({ status: await page.evaluate(() => (document.querySelector('.doc-status')?.innerText || '').trim()) })

// ⑰ 目录重新出现
await goto('http://localhost:5173/#/panelx/list/QC_SELF_CATALOG')
await page.screenshot({ path: dir + '/step-17-catalog-back.png', fullPage: false })
out({ catalogBack: await page.evaluate(() => [...document.querySelectorAll('.catalog-sheet tbody tr')].map((tr) => (tr.textContent || '').replace(/\s+/g, ' ').trim())) })
task.finish({ keep: [] })
