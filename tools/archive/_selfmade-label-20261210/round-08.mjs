// round-08: 类名冲突修完后复看查询页（5173 与 8090 各一次）：工具栏「批次起止」仍是普通文字，
// 弹窗是标识卡版式；并确认 8090 已换到新 chunk。
const DIR = 'C:/Users/vigna/ego/selfmade-label-20261210'
const task = await taskSpace('selfmade-label-20261210')
const page = task.page('p1')

async function check(base, tag) {
  await page.goto(base + '/#/rd/selfmadeQuery', { timeout: 60000 })
  await page.waitForTimeout(4000)
  const bar = await page.evaluate(() => {
    const el = document.querySelector('.smq-bar .smq-label')
    const cs = el ? getComputedStyle(el) : null
    return {
      text: el ? el.textContent.trim() : '(none)',
      fontSize: cs ? cs.fontSize : '',
      border: cs ? cs.borderTopWidth + ' ' + cs.borderTopStyle : '',
      display: cs ? cs.display : '',
      chunk: [...document.querySelectorAll('script[src]')].map((s) => s.src).find((s) => s.includes('index-')) || '',
    }
  })
  console.log(tag + ' bar: ' + JSON.stringify(bar))
  await page.screenshot({ path: `${DIR}/round-08-${tag}-query.png` })

  const clicked = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.el-table__body button')].find((b) => (b.textContent || '').includes('打印二维码'))
    if (!btn) return false
    btn.click()
    return true
  })
  await page.waitForTimeout(1200)
  const dialog = await page.evaluate(() => {
    const card = document.querySelector('.smq-lblcard')
    const d = document.querySelector('.el-dialog')
    const k = [...(d ? d.querySelectorAll('.smq-lblcard-row .k') : [])]
    const v = [...(d ? d.querySelectorAll('.smq-lblcard-row .v') : [])]
    const cs = card ? getComputedStyle(card) : null
    return {
      title: (d && d.querySelector('.el-dialog__title') ? d.querySelector('.el-dialog__title').textContent : '') || '',
      rows: k.map((x, i) => (x.textContent || '') + (v[i] ? v[i].textContent : '')),
      cardBorder: cs ? cs.borderTopWidth : '',
      cardDisplay: card ? card.style.display || getComputedStyle(card).display : '',
      hasImg: !!(d && d.querySelector('.smq-lblcard-qr img')),
      kTops: k.map((x) => Math.round(x.getBoundingClientRect().top)),
      vTops: v.map((x) => Math.round(x.getBoundingClientRect().top)),
    }
  })
  console.log(tag + ' dialog: ' + JSON.stringify({ clicked, ...dialog }, null, 2))
  await page.screenshot({ path: `${DIR}/round-08-${tag}-dialog.png` })
  // 关掉弹窗（不打印）
  await page.evaluate(() => {
    const d = document.querySelector('.el-dialog')
    const btn = d && [...d.querySelectorAll('button')].find((b) => (b.textContent || '').includes('关闭'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(400)
}

await check('http://localhost:5173', '5173')
await check('http://127.0.0.1:8090', '8090')
