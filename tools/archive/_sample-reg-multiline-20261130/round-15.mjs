/* round-15:最终验收——硬刷新后量列宽/行高/截断,截主视图 + 点格进 textarea 的编辑态 */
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
  const ths = [...table.querySelectorAll('.el-table__header-wrapper th')]
  const headers = ths.map((th) => (th.innerText || '').replace(/[⇅]/g, '').trim())
  const body = [...table.querySelectorAll('.el-table__body-wrapper tbody tr')]
  const row0 = body[0]
  const cols = headers.map((h, i) => {
    const td = row0?.children[i]
    const span = td?.querySelector('.cell-lazy')
    const cs = span ? getComputedStyle(span) : null
    return {
      h, w: Math.round(td?.getBoundingClientRect().width || 0),
      multiline: span ? span.className.includes('cell-multiline') : null,
      wrap: cs?.whiteSpace, trunc: span ? (cs?.textOverflow === 'ellipsis' && span.scrollWidth > span.clientWidth + 1) : null,
    }
  })
  return { cols, rows: body.slice(0, 6).map((tr) => Math.round(tr.getBoundingClientRect().height)), total: (document.querySelector('.el-pagination__total')?.textContent || '').trim() }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: OUT + 'round-15-final.png' })

// 编辑态:点「测试周期」格 → textarea(多行输入)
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
  return { hasTextarea: !!ta, cls: ta?.closest('.multi-text') ? 'multi-text' : null, rows: ta?.rows, value: ta ? String(ta.value) : null }
})
console.log('editor:', JSON.stringify(editor))
await page.screenshot({ path: OUT + 'round-15b-editor.png' })
