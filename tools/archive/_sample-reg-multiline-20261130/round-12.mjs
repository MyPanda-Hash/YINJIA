/* round-12:8090 新前端验证——多行文本三列折行 + 列宽 + 点格进入 textarea 编辑 */
const fs = await import('node:fs/promises')
const OUT = 'C:/Users/vigna/ego/sample-reg-multiline-20261130/'
await fs.mkdir(OUT, { recursive: true })
const spaces = await listTaskSpaces()
const entry = spaces.find((s) => s.name === 'sample-reg-multiline-20261130')
const task = entry ? (entry.ownership === 'user' ? await claimTaskSpace(entry.id) : await taskSpace(entry.id)) : await taskSpace('sample-reg-multiline-20261130')
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))
const log = (...a) => console.log(...a)

await page.goto('http://127.0.0.1:8090/#/panelx/list/SAMPLE_REG', { timeout: 60000 })
await page.waitForTimeout(2000)
try { await page.cdp('Page.reload', { ignoreCache: true }) } catch (e) { log('reload err ' + e.message) }
await page.waitForTimeout(9000)

const info = await page.evaluate(() => {
  const table = document.querySelector('.panelx-list .detail .el-table')
  if (!table) return { err: 'no table', hash: location.hash }
  const ths = [...table.querySelectorAll('.el-table__header-wrapper th')]
  const headers = ths.map((th) => (th.innerText || '').replace(/[⇅]/g, '').trim())
  const body = [...table.querySelectorAll('.el-table__body-wrapper tbody tr')]
  const widths = headers.map((h, i) => ({ h, w: Math.round(body[0]?.children[i]?.getBoundingClientRect().width || 0) }))
  const rowH = body.slice(0, 6).map((tr) => Math.round(tr.getBoundingClientRect().height))
  const cellInfo = (label, rowIdx = 0) => {
    const idx = headers.indexOf(label)
    const td = body[rowIdx]?.children[idx]
    const span = td?.querySelector('.cell-lazy')
    const cs = span ? getComputedStyle(span) : null
    return {
      label, rowIdx,
      text: (td?.innerText || '').replace(/\s+/g, ' ').trim(),
      spanCls: span?.className, whiteSpace: cs?.whiteSpace, textOverflow: cs?.textOverflow,
      tdH: Math.round(td?.getBoundingClientRect().height || 0), tdW: Math.round(td?.getBoundingClientRect().width || 0),
      truncated: span ? span.scrollWidth > span.clientWidth + 1 && cs?.textOverflow === 'ellipsis' : null,
    }
  }
  return { headers, widths, rowH, cells: [cellInfo('测试周期'), cellInfo('检测标准'), cellInfo('检测标准备注'), cellInfo('备注'), cellInfo('检测元素')] }
})
log(JSON.stringify(info, null, 2))
await page.screenshot({ path: OUT + 'round-12-8090-multiline.png' })

// 点「测试周期」格 → 应出现可多行的 textarea 编辑器
const edit = await page.evaluate(() => {
  const table = document.querySelector('.panelx-list .detail .el-table')
  const ths = [...table.querySelectorAll('.el-table__header-wrapper th')]
  const headers = ths.map((th) => (th.innerText || '').replace(/[⇅]/g, '').trim())
  const idx = headers.indexOf('测试周期')
  const tr = table.querySelector('.el-table__body-wrapper tbody tr')
  const span = tr.children[idx]?.querySelector('.cell-lazy')
  if (span) span.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return !!span
})
await page.waitForTimeout(800)
const editor = await page.evaluate(() => {
  const ta = document.querySelector('.panelx-list .detail textarea')
  const wrap = document.querySelector('.panelx-list .detail .multi-text')
  return { hasTextarea: !!ta, cls: wrap?.className || null, rows: ta ? ta.rows : null, value: ta ? String(ta.value).slice(0, 30) : null }
})
log('editor:', JSON.stringify(editor))
await page.screenshot({ path: OUT + 'round-12b-cell-editor.png' })
log('DONE')
