// round-23: 出货检验（功能）/ 检验委托单 / 首件检验单 草稿态长文本控件的实际可见性
const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204'
const task = await taskSpace('qc-paper-audit-20261204')
const page = task.page('p1')

async function login() {
  await page.goto('http://localhost:5173/', { timeout: 60000 })
  await page.waitForTimeout(1200)
  await page.evaluate(async () => {
    const r = await fetch('/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
    })
    const j = await r.json()
    localStorage.setItem('mes_token', j.data.token)
    localStorage.setItem('mes_user', JSON.stringify(j.data.user))
    localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
  })
  await page.goto('http://localhost:5173/#/dashboard', { timeout: 60000 })
  await page.waitForTimeout(600)
  await page.reload()
  await page.waitForTimeout(4500)
}

async function openAndAdd(code) {
  await page.goto(`http://localhost:5173/#/panelx/list/${code}`, { timeout: 60000 })
  await page.waitForTimeout(6500)
  const status = await page.evaluate(() => (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').match(/▶\s*(\S+)/)?.[1] || '')
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '新增')
    if (btn) btn.click()
  })
  await page.waitForTimeout(4500)
  return status
}

async function del() {
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '删除')
    if (btn) btn.click()
  })
  await page.waitForTimeout(900)
  await page.evaluate(() => {
    const box = document.querySelector('.el-message-box')
    const b = box && [...box.querySelectorAll('button')].find((x) => /确定|删除|确认/.test((x.textContent || '').trim()))
    if (b) b.click()
  })
  await page.waitForTimeout(2200)
}

const LONG = '检验依据：GB/T 5750.1~5750.13-2023《生活饮用水标准检验方法》全部适用章节；GB/T 17219-1998；'
  + '外加客户《出货检验计划》里的内控限值与抽样方案（AQL 1.0，一般检验水平 II）END'

await login()

// ① 出货检验（功能）
const s1 = await openAndAdd('QC_PROC_INSP')
const m1 = await page.evaluate((LONG) => {
  const el = document.querySelector('.qr-sheet')
  const inst = el && el.__vueParentComponent
  if (!inst) return { ok: false }
  const head = inst.props.head
  head['规格型号'] = LONG
  head['检验方案'] = LONG
  inst.emit && inst.emit('dirty')
  return { ok: true }
}, LONG)
await page.waitForTimeout(900)
const d1 = await page.evaluate(() => {
  const tds = [...document.querySelectorAll('.qr-sheet .qr-head-table td')]
  const cells = tds.map((td) => {
    const inp = td.querySelector('input')
    const span = td.querySelector('.qr-cell-text')
    return {
      tag: inp ? 'INPUT' : (span ? 'SPAN' : '?'),
      w: inp ? inp.clientWidth : (span ? Math.round(span.getBoundingClientRect().width) : null),
      scrollW: inp ? inp.scrollWidth : null,
      textLen: (inp?.value || span?.textContent || '').length,
    }
  })
  return cells
})
console.log('PROC', JSON.stringify({ status: s1, m1, cells: d1 }))
await page.screenshot({ path: OUT + '/proc-long.png', fullPage: true })
await del()

// ② 检验委托单
const s2 = await openAndAdd('INSP_COMMISSION')
const m2 = await page.evaluate((LONG) => {
  const el = document.querySelector('.ic-sheet')
  const inst = el && el.__vueParentComponent
  if (!inst) return { ok: false }
  const head = inst.props.head
  head['检验依据'] = LONG
  head['委托单位地址'] = '广东省惠州市惠阳区淡水街道白云五路 88 号银嘉工业园 A 栋 3 楼（END）'
  head['备注'] = LONG
  inst.emit && inst.emit('dirty')
  return { ok: true }
}, LONG)
await page.waitForTimeout(900)
const d2 = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.ic-sheet .ic-grid tr')]
  const out = []
  rows.forEach((tr) => {
    const txt = (tr.textContent || '').replace(/\s+/g, ' ')
    if (!/检验依据|委托单位/.test(txt)) return
    const inp = tr.querySelector('input')
    const ta = tr.querySelector('textarea')
    if (inp) out.push({ row: txt.slice(0, 14), tag: 'INPUT', w: inp.clientWidth, scrollW: inp.scrollWidth })
    if (ta) out.push({ row: txt.slice(0, 14), tag: 'TEXTAREA', h: ta.clientHeight, scrollH: ta.scrollHeight, rows: ta.rows })
  })
  return out
})
console.log('COMMISSION', JSON.stringify({ status: s2, m2, rows: d2 }))
await page.screenshot({ path: OUT + '/commission-long.png', fullPage: true })
await del()

// ③ 首件检验单
const s3 = await openAndAdd('QC_FIRST_INSP')
const m3 = await page.evaluate((LONG) => {
  const el = document.querySelector('.fi-sheet')
  const inst = el && el.__vueParentComponent
  if (!inst) return { ok: false }
  const head = inst.props.head
  const keys = Object.keys(head)
  return { ok: true, keys }
}, LONG)
console.log('FIRST keys', JSON.stringify({ status: s3, m3 }))
const d3 = await page.evaluate(() => {
  const tas = [...document.querySelectorAll('.fi-sheet .fi-head textarea')]
  return tas.map((ta) => ({ rows: ta.rows, h: ta.clientHeight, scrollH: ta.scrollHeight, val: (ta.value || '').slice(0, 20) }))
})
console.log('FIRST textareas', JSON.stringify(d3))
await page.screenshot({ path: OUT + '/first-long.png', fullPage: true })
await del()

await task.finish({ keep: [] })
