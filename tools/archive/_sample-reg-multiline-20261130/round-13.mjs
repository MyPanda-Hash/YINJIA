/* round-13:列宽迭代测量(硬刷新 → 各列宽/行高/多行文本列状态 + 截图) */
const fs = await import('node:fs/promises')
const OUT = 'C:/Users/vigna/ego/sample-reg-multiline-20261130/'
const tag = process.argv[2] || 'r13'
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
  if (!table) return { err: 'no table' }
  const ths = [...table.querySelectorAll('.el-table__header-wrapper th')]
  const headers = ths.map((th) => (th.innerText || '').replace(/[⇅]/g, '').trim())
  const body = [...table.querySelectorAll('.el-table__body-wrapper tbody tr')]
  const widths = headers.map((h, i) => { const td = body[0]?.children[i]; return { h, w: Math.round(td?.getBoundingClientRect().width || 0) } })
  const rows = body.slice(0, 6).map((tr) => Math.round(tr.getBoundingClientRect().height))
  const trunc = headers.map((h, i) => {
    const td = body[0]?.children[i]
    const span = td?.querySelector('.cell-lazy')
    if (!span) return { h, trunc: null }
    return { h, trunc: getComputedStyle(span).textOverflow === 'ellipsis' && span.scrollWidth > span.clientWidth + 1 }
  })
  return { widths, rows, trunc }
})
console.log(JSON.stringify(info))
await page.screenshot({ path: OUT + tag + '.png' })
