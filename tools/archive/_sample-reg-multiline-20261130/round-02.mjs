/* round-02:改前取证(正常窗口 1400x900)——按列名匹配表头,量行高/宽度/截断状态 */
const fs = await import('node:fs/promises')
const OUT = 'C:/Users/vigna/ego/sample-reg-multiline-20261130/'
await fs.mkdir(OUT, { recursive: true })
const spaces = await listTaskSpaces()
const entry = spaces.find((s) => s.name === 'sample-reg-multiline-20261130')
const task = entry ? (entry.ownership === 'user' ? await claimTaskSpace(entry.id) : await taskSpace(entry.id)) : await taskSpace('sample-reg-multiline-20261130')
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))
const log = (...a) => console.log(...a)

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) {
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { width: 1400, height: 900 } })
  }
} catch (e) { log('resize skip: ' + e.message) }
await page.waitForTimeout(800)

await page.goto('http://127.0.0.1:8090/#/panelx/list/SAMPLE_REG', { timeout: 60000 })
await page.waitForTimeout(6000)

const info = await page.evaluate(() => {
  const box = document.querySelector('.panelx-list .detail')
  const ths = [...document.querySelectorAll('.panelx-list .detail .el-table__header-wrapper th')]
  const headers = ths.map((th) => (th.innerText || '').replace(/[⇅]/g, '').trim())
  const body = [...document.querySelectorAll('.panelx-list .detail .el-table__body-wrapper tbody tr')]
  const pick = (label) => {
    const idx = headers.findIndex((h) => h === label)
    if (idx < 0) return { label, idx, err: 'no header', headers }
    const cells = body.slice(0, 3).map((tr) => {
      const td = tr.children[idx]
      const span = td?.querySelector('.cell-lazy') || td?.querySelector('.cell > span')
      const target = span || td?.querySelector('.cell')
      const cs = target ? getComputedStyle(target) : null
      return {
        text: (td?.innerText || '').replace(/\s+/g, ' ').trim(),
        textLen: (td?.innerText || '').trim().length,
        spanCls: span ? span.className : null,
        whiteSpace: cs?.whiteSpace, textOverflow: cs?.textOverflow, overflow: cs?.overflow,
        cellH: Math.round(td?.getBoundingClientRect().height || 0),
        tdW: Math.round(td?.getBoundingClientRect().width || 0),
        scrollW: span ? span.scrollWidth : null, clientW: span ? span.clientWidth : null,
      }
    })
    return { label, idx, cells }
  }
  return {
    hash: location.hash,
    detailW: box ? Math.round(box.getBoundingClientRect().width) : null,
    rowCount: body.length,
    total: (document.querySelector('.el-pagination__total')?.textContent || '').trim(),
    testPeriod: pick('测试周期'),
    stdRemark: pick('检测标准备注'),
    firstRowH: body[0] ? Math.round(body[0].getBoundingClientRect().height) : null,
  }
})
log(JSON.stringify(info, null, 2))
await page.screenshot({ path: OUT + 'round-02-before-1400.png' })
log('DONE')
