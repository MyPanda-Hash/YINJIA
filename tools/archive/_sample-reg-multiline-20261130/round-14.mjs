/* round-14:滚到长文本行(序号42 检测标准备注 41 字 / 序号55 备注 25 字),确认整段折行不被截 */
const fs = await import('node:fs/promises')
const OUT = 'C:/Users/vigna/ego/sample-reg-multiline-20261130/'
await fs.mkdir(OUT, { recursive: true })
const spaces = await listTaskSpaces()
const entry = spaces.find((s) => s.name === 'sample-reg-multiline-20261130')
const task = entry ? (entry.ownership === 'user' ? await claimTaskSpace(entry.id) : await taskSpace(entry.id)) : await taskSpace('sample-reg-multiline-20261130')
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))

const out = await page.evaluate(() => {
  const table = document.querySelector('.panelx-list .detail .el-table')
  const ths = [...table.querySelectorAll('.el-table__header-wrapper th')]
  const headers = ths.map((th) => (th.innerText || '').replace(/[⇅]/g, '').trim())
  const body = [...table.querySelectorAll('.el-table__body-wrapper tbody tr')]
  const pick = (tr, label) => {
    const td = tr.children[headers.indexOf(label)]
    const span = td?.querySelector('.cell-lazy')
    return {
      label,
      text: (td?.innerText || '').replace(/\s+/g, ' ').trim(),
      textLen: (td?.innerText || '').trim().length,
      h: Math.round(td?.getBoundingClientRect().height || 0),
      spanCls: span?.className,
      truncated: span ? getComputedStyle(span).textOverflow === 'ellipsis' && span.scrollWidth > span.clientWidth + 1 : null,
    }
  }
  // 找到「检测标准备注」最长 / 「备注」非空的行
  const idxNo = headers.indexOf('序号')
  const idxRemark = headers.indexOf('检测标准备注')
  const idxNote = headers.indexOf('备注')
  let longRow = null, noteRow = null
  for (const tr of body) {
    const r = (tr.innerText || '').trim().length
    const t = tr.children[idxRemark]?.innerText || ''
    const note = tr.children[idxNote]?.innerText || ''
    if (!longRow && t.trim().length >= 20) longRow = tr
    if (!noteRow && note.trim().length >= 1) noteRow = tr
  }
  if (longRow) longRow.scrollIntoView({ block: 'center' })
  return {
    rowCount: body.length,
    longRow: longRow ? { 序号: longRow.children[idxNo]?.innerText.trim(), 检测标准备注: pick(longRow, '检测标准备注'), 测试周期: pick(longRow, '测试周期'), rowH: Math.round(longRow.getBoundingClientRect().height) } : null,
    noteRow: noteRow ? { 序号: noteRow.children[idxNo]?.innerText.trim(), 备注: pick(noteRow, '备注'), rowH: Math.round(noteRow.getBoundingClientRect().height) } : null,
  }
})
console.log(JSON.stringify(out, null, 2))
await page.waitForTimeout(500)
await page.screenshot({ path: OUT + 'round-14-long-rows.png' })
