/* round-06:先切走再切回(强制重挂组件、重取面板配置),再量两列折行状态 */
const fs = await import('node:fs/promises')
const OUT = 'C:/Users/vigna/ego/sample-reg-multiline-20261130/'
await fs.mkdir(OUT, { recursive: true })
const spaces = await listTaskSpaces()
const entry = spaces.find((s) => s.name === 'sample-reg-multiline-20261130')
const task = entry ? (entry.ownership === 'user' ? await claimTaskSpace(entry.id) : await taskSpace(entry.id)) : await taskSpace('sample-reg-multiline-20261130')
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))
const log = (...a) => console.log(...a)

await page.goto('http://127.0.0.1:8090/#/panelx/list/INSP_COMMISSION', { timeout: 60000 })
await page.waitForTimeout(2500)
await page.goto('http://127.0.0.1:8090/#/panelx/list/SAMPLE_REG', { timeout: 60000 })
await page.waitForTimeout(7000)

const info = await page.evaluate(() => {
  const ths = [...document.querySelectorAll('.panelx-list .detail .el-table__header-wrapper th')]
  const headers = ths.map((th) => (th.innerText || '').replace(/[⇅]/g, '').trim())
  const body = [...document.querySelectorAll('.panelx-list .detail .el-table__body-wrapper tbody tr')]
  const pick = (label) => {
    const idx = headers.findIndex((h) => h === label)
    if (idx < 0) return { label, idx, err: 'no header' }
    const cells = body.slice(0, 3).map((tr) => {
      const td = tr.children[idx]
      const span = td?.querySelector('.cell-lazy') || td?.querySelector('.cell > span')
      const cs = span ? getComputedStyle(span) : null
      const r = td?.getBoundingClientRect()
      return {
        text: (td?.innerText || '').replace(/\s+/g, ' ').trim(),
        spanCls: span ? span.className : null,
        whiteSpace: cs?.whiteSpace, textOverflow: cs?.textOverflow, overflow: cs?.overflow,
        tdH: Math.round(r?.height || 0), tdW: Math.round(r?.width || 0),
        scrollW: span ? span.scrollWidth : null, clientW: span ? span.clientWidth : null,
      }
    })
    return { label, idx, cells }
  }
  return {
    headers, rowCount: body.length,
    rowHeights: body.slice(0, 5).map((tr) => Math.round(tr.getBoundingClientRect().height)),
    testPeriod: pick('测试周期'),
    stdRemark: pick('检测标准备注'),
  }
})
log(JSON.stringify(info, null, 2))
await page.screenshot({ path: OUT + 'round-06-after-reload.png' })
log('DONE')
