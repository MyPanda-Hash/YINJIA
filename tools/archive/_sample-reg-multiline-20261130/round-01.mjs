/* round-01:送样登记表「内部检测目录」改前取证(8090 打包版)
   关注:测试周期 / 检测标准备注 两列是否被截断(ellipsis)、单元格 white-space、行高。 */
const fs = await import('node:fs/promises')
const OUT = 'C:/Users/vigna/ego/sample-reg-multiline-20261130/'
await fs.mkdir(OUT, { recursive: true })
const spaces = await listTaskSpaces()
const entry = spaces.find((s) => s.name === 'sample-reg-multiline-20261130')
const task = entry ? (entry.ownership === 'user' ? await claimTaskSpace(entry.id) : await taskSpace(entry.id)) : await taskSpace('sample-reg-multiline-20261130')
const page = (await task.pages())[0] ?? (await task.adopt((await task.tabs())[0].page))
const log = (...a) => console.log(...a)

await page.goto('http://127.0.0.1:8090/#/panelx/list/SAMPLE_REG', { timeout: 60000 })
await page.waitForTimeout(5000)

// 登录页兜底
const needLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))
log('needLogin=', needLogin)
if (needLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
    const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (acc) setVal(acc, 'admin')
    if (pwd) setVal(pwd, '123456')
  })
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(6000)
  await page.goto('http://127.0.0.1:8090/#/panelx/list/SAMPLE_REG', { timeout: 60000 })
  await page.waitForTimeout(6000)
}

const info = await page.evaluate(() => {
  const ths = [...document.querySelectorAll('.panelx-list .detail .el-table__header-wrapper th')]
  const headers = ths.map((th) => (th.innerText || '').trim())
  const body = [...document.querySelectorAll('.panelx-list .detail .el-table__body-wrapper tbody tr')]
  const pick = (label) => {
    const idx = headers.indexOf(label)
    if (idx < 0) return { label, idx, err: 'no header' }
    const cells = body.slice(0, 3).map((tr) => {
      const td = tr.children[idx]
      const span = td?.querySelector('.cell-lazy, .cell > span')
      const cs = span ? getComputedStyle(span) : getComputedStyle(td?.querySelector('.cell') || td)
      return {
        text: (td?.innerText || '').replace(/\s+/g, ' ').trim(),
        textLen: (td?.innerText || '').trim().length,
        spanCls: span ? span.className : null,
        whiteSpace: cs.whiteSpace,
        textOverflow: cs.textOverflow,
        overflow: cs.overflow,
        cellH: Math.round(td?.getBoundingClientRect().height || 0),
        scrollW: span ? span.scrollWidth : null,
        clientW: span ? span.clientWidth : null,
      }
    })
    return { label, idx, cells }
  }
  return {
    hash: location.hash,
    headers,
    rowCount: body.length,
    total: (document.querySelector('.el-pagination__total')?.textContent || '').trim(),
    testPeriod: pick('测试周期'),
    stdRemark: pick('检测标准备注'),
  }
})
log(JSON.stringify(info, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { log('restore skip: ' + e.message) }
await page.screenshot({ path: OUT + 'round-01-before.png' })
log('DONE')
