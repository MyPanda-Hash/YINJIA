// round-08:真链路 —— ① 读 SALE_OUT 表单描述符,确认「销售订单行号 / 是否赠品」确实下发到前端;
// ② 在 5173 上选中 XSCK-20270901-00001(3 物料 × 卖+赠),拦 window.print 后点「打印 → 出货单」,
//    抓打印层 HTML 核对:赠品单独成行、备注带「赠品」、合计含赠品。
const task = await taskSpace('shipnote-paper-20261203')
const page = task.page('p1')
const log = (...a) => console.log(...a)

await page.goto('http://localhost:5173/#/panelx/list/SALE_OUT', { timeout: 40000 })
await page.waitForTimeout(3500)

// 登录过期就自动登录(登录工厂默认 YJ=正式库)
const hasToken = await page.evaluate(() => !!localStorage.getItem('mes_token'))
if (!hasToken) {
  log('无 token,自动登录')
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
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(4000)
  await page.goto('http://localhost:5173/#/panelx/list/SALE_OUT', { timeout: 40000 })
  await page.waitForTimeout(3500)
}

// ① 描述符探针(与「出货单」分支同一接口)
const desc = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const r = await fetch('/api/px/getFormDescriptor?panelCode=SALE_OUT&code=' + encodeURIComponent('XSCK-20270901-00001'), {
    headers: { Authorization: 'Bearer ' + token, 'Accept-Language': 'zh-CN' },
  })
  const j = await r.json()
  const body = j?.data ?? j?.result ?? j
  const doc = body?.data || {}
  const detail = body?.detailData || {}
  const firstKey = Object.keys(detail)[0]
  const lines = (firstKey ? detail[firstKey] : []) || []
  return {
    http: r.status,
    docNo: doc['单据编号'],
    lineCount: lines.length,
    keys: lines[0] ? Object.keys(lines[0]).slice(0, 60) : [],
    sample: lines.map((l) => ({
      存货编码: l['存货编码'], 数量: l['数量'], 售价: l['售价'], 销售金额: l['销售金额'],
      销售订单行号: l['销售订单行号'], 是否赠品: l['是否赠品'], 源单编号: l['源单编号'], 批次号: l['批次号'],
    })),
  }
})
log('描述符 =', JSON.stringify(desc, null, 2))

// ② 真按钮:选中那张单 → 打印 → 出货单(拦 window.print 抓打印层)
await page.evaluate(() => {
  window.__ship = { called: 0, html: '', title: '' }
  window.print = () => {
    window.__ship.called += 1
    window.__ship.html = (document.getElementById('yj-print-host') || {}).innerHTML || ''
    window.__ship.title = document.title
  }
})

const picked = await page.evaluate(() => {
  const t = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const rows = [...document.querySelectorAll('.el-table__row, tr')].filter((el) => t(el).includes('XSCK-20270901-00001'))
  if (!rows.length) return 'no-row'
  const row = rows[0]
  const cell = row.querySelector('td') || row
  cell.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  cell.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  cell.click()
  return 'picked: ' + t(row).slice(0, 60)
})
log('选单 =', picked)
await page.waitForTimeout(1200)

const opened = await page.evaluate(() => {
  const t = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const nameSpan = [...document.querySelectorAll('span.act-name')].find((el) => t(el) === '打印')
  const group = nameSpan?.closest('.tb-group')
  if (!group) return 'no-print-group'
  const caret = group.querySelector('.tb-caret, .caret, .tb-arrow')
    || [...group.children].find((c) => c !== nameSpan?.closest('.tb-main'))
  if (!caret) return 'no-caret'
  caret.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  caret.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  caret.click?.()
  return 'caret clicked'
})
log('开打印组 =', opened)
await page.waitForTimeout(1000)

const items = await page.evaluate(() => {
  const t = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  return [...document.querySelectorAll('.tb-menu .act-name, .tb-menu *')].filter((el) => el.offsetParent !== null).map(t).filter(Boolean)
})
log('菜单项 =', JSON.stringify([...new Set(items)]))

const clicked = await page.evaluate(() => {
  const t = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const menu = [...document.querySelectorAll('.tb-menu')].find((el) => el.offsetParent !== null)
  if (!menu) return 'no-menu'
  const hit = [...menu.querySelectorAll('*')].filter((el) => t(el) === '出货单').pop()
  if (!hit) return 'no-item'
  hit.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  hit.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  hit.click?.()
  return 'clicked 出货单'
})
log('点出货单 =', clicked)
await page.waitForTimeout(3000)

const out = await page.evaluate(() => {
  const html = window.__ship.html || ''
  const plain = html.replace(/<style[\s\S]*?<\/style>/g, '')
  const doc = new DOMParser().parseFromString('<div>' + plain + '</div>', 'text/html')
  const rows = [...doc.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((td) => (td.textContent || '').trim()))
  const pageRule = (html.match(/@page\{[^}]*\}/) || [''])[0]
  return {
    called: window.__ship.called,
    title: window.__ship.title,
    htmlLen: html.length,
    pageRule,
    rowCount: rows.length,
    rows,
    hasGiftMark: html.includes('赠品'),
  }
})
log('打印层 =', JSON.stringify(out, null, 2))

const fs = await import('node:fs/promises')
if (out.htmlLen) {
  const html = await page.evaluate(() => window.__ship.html || '')
  await fs.writeFile('C:/Users/Lenovo/ego/shipnote-paper-20261203/shipnote-printed.html', html, 'utf8')
}
await task.finish({ keep: [] })
