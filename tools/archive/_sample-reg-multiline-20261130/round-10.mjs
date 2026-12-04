/* round-10:CDP 硬刷新(ignoreCache)后量列宽/行高/折行状态 */
const fs = await import('node:fs/promises')
const OUT = 'C:/Users/vigna/ego/sample-reg-multiline-20261130/'
await fs.mkdir(OUT, { recursive: true })
const spaces = await listTaskSpaces()
const entry = spaces.find((s) => s.name === 'sample-reg-multiline-20261130')
const task = entry ? (entry.ownership === 'user' ? await claimTaskSpace(entry.id) : await taskSpace(entry.id)) : await taskSpace('sample-reg-multiline-20261130')
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))

await page.goto('http://127.0.0.1:8090/#/panelx/list/SAMPLE_REG', { timeout: 60000 })
await page.waitForTimeout(1500)
try { await page.cdp('Page.reload', { ignoreCache: true }) } catch (e) { console.log('reload err ' + e.message) }
await page.waitForTimeout(9000)

const info = await page.evaluate(() => {
  const table = document.querySelector('.panelx-list .detail .el-table')
  if (!table) return { err: 'no table', hash: location.hash, body: document.body.innerText.slice(0, 120) }
  const ths = [...table.querySelectorAll('.el-table__header-wrapper th')]
  const headers = ths.map((th) => (th.innerText || '').replace(/[⇅]/g, '').trim())
  const body = [...table.querySelectorAll('.el-table__body-wrapper tbody tr')]
  const widths = headers.map((h, i) => ({ h, w: Math.round(body[0]?.children[i]?.getBoundingClientRect().width || 0) }))
  const cellInfo = (label) => {
    const idx = headers.indexOf(label)
    const td = body[0]?.children[idx]
    const span = td?.querySelector('.cell-lazy')
    const cs = span ? getComputedStyle(span) : null
    return { label, spanCls: span?.className, whiteSpace: cs?.whiteSpace, tdH: Math.round(td?.getBoundingClientRect().height || 0) }
  }
  return {
    widths, rowH: body.slice(0, 4).map((tr) => Math.round(tr.getBoundingClientRect().height)),
    cells: ['测试周期', '检测标准', '检测标准备注', '备注'].map(cellInfo),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: OUT + 'round-10-hardreload.png' })
