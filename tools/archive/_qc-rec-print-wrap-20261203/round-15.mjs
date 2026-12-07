// round-15: 在测试账套按用户截图造一张同内容检验报告(8 行),保存后留给他自己打开看
const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203'
const task = await taskSpace('qc-insp-rec-print-20261203')
const page = task.page('p1')

const ROWS = [
  ['粒度分布', '+80≤15%、-3250≤5% (15%≤80≤25%≤25%让步接收, >25拒收, -325>7拒收)', '称取样品100g，用80、150、250、325目筛网分20分钟，每档筛上物称重并记录筛余率，重复两次取平均值'],
  ['水分', '≤8%合格 (8%-10%让步接收, >10%拒收)', '称取3g样品置水分仪中测量'],
  ['灰分', '≤5% (5%-6%让步接收, >6%拒收)', '称取炭粉置破碎机中进行破碎，破碎后将样品用200目筛网进行筛分'],
  ['PH值改变值', '≤5合格 (5-5.2允收)', '将120℃烘烤4h干燥后的活性炭粉，取10g干燥后的活性炭粉放入锥形瓶'],
  ['THD值', '≤1500合格 (1500-1800让步接收, >1800拒收)', '将120℃烘烤4h干燥后的活性炭粉，取10g干燥后的活性炭粉放入锥形瓶'],
  ['碘值', '≥950', '称取炭粉置破碎机中进行破碎，破碎后将样品用200目筛网进行筛分'],
  ['振实密度', '振实密度搜集数据', '称取炭粉试样40-60g左右，倒入振实密度仪上方100ml量筒中，震动至体积不变'],
  ['安全浸泡', '砷增加量≤0.001mg/L\n铝增加量≤0.04mg/L\n铅增加量≤0.001mg/L\n铁增加量≤0.06mg/L\n锰增加量≤0.03mg/L\n锌增加量≤0.2mg/L', '称取10g炭粉用100ml纯水搅拌清洗3次，炭粉:纯水(1:10)，第一次…'],
]

await page.goto('http://localhost:5173/', { timeout: 60000 })
await page.waitForTimeout(1500)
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
await page.waitForTimeout(700)
await page.reload()
await page.waitForTimeout(4500)
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(6500)

// 第一张若是草稿就沿用,否则新增
let status = await page.evaluate(() => (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').match(/检验数据记录\s*▶\s*(\S+)/)?.[1] || '')
if (status !== '草稿') {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '新增')
    if (btn) btn.click()
  })
  await page.waitForTimeout(4500)
}
console.log('start status', status)

// 清空已有明细行?新单为 0 行;若有旧行先删(页面上的 ×)
for (let i = 0; i < 12; i++) {
  const removed = await page.evaluate(() => {
    const del = document.querySelector('.qc-rec-sheet .qr-table tbody td.c-op .qr-del')
    if (del) { del.click(); return true }
    return false
  })
  if (!removed) break
  await page.waitForTimeout(300)
}
// 加 8 行
for (let i = 0; i < ROWS.length; i++) {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.qc-rec-sheet .qr-add')].find((el) => (el.textContent || '').includes('新增检验项'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(300)
}

const seeded = await page.evaluate((ROWS) => {
  const inst = document.querySelector('.qc-rec-sheet').__vueParentComponent
  const head = inst.props.head
  head['物料名称'] = '鑫恒（80-250）'
  head['物料编码'] = 'YJ-XH-001'
  head['物料批次'] = '20261203'
  head['来料数量'] = '3000kg'
  head['文件编码'] = 'YJ-QR-01'
  head['检验依据'] = 'YJ-Q-03'
  head['检验日期'] = '2026-12-03'
  head['来料日期'] = ''
  head['检验结论'] = '合格'
  head['处理意见'] = '继续使用'
  const items = head.detail.items
  items.forEach((row, i) => {
    const r = ROWS[i]
    if (!r) return
    row['检验项'] = r[0]
    row['检测标准'] = r[1]
    row['检验方法'] = r[2]
    row['结果1'] = ''
    row['单项判定'] = '合格'
  })
  inst.emit && inst.emit('dirty')
  return { items: items.length, headName: head['物料名称'] }
}, ROWS)
await page.waitForTimeout(1200)
console.log('seeded', JSON.stringify(seeded))

// 保存
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].filter((el) => (el.textContent || '').trim() === '保存')[0]
  if (btn) btn.click()
})
await page.waitForTimeout(5000)
const saved = await page.evaluate(() => ({
  msg: [...document.querySelectorAll('.el-message')].map((el) => (el.textContent || '').trim()).join(' | '),
  no: (document.querySelector('.qr-head-table')?.innerText || '').replace(/\s+/g, ' ').match(/(JYSJ[-\w]+)/)?.[1] || '',
  status: (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').slice(0, 40),
}))
console.log('saved', JSON.stringify(saved))

// 重新打开面板,确认已落库
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(6500)
const verify = await page.evaluate(() => {
  const sheet = document.querySelector('.qc-rec-sheet')
  const rows = [...sheet.querySelectorAll('.qr-table tbody tr')]
  return {
    docNo: (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').match(/第\s*1\s*\/\s*\d+/)?.[0] || '',
    status: (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').slice(0, 40),
    head: (sheet.querySelector('.qr-head-table')?.innerText || '').replace(/\s+/g, ' ').slice(0, 150),
    rowCount: rows.length,
    methods: rows.map((tr) => {
      const td = tr.querySelector('td.c-method')
      const ta = td?.querySelector('textarea')
      return {
        item: (tr.querySelector('td.c-item')?.innerText || '').replace(/\s+/g, ' ').trim(),
        tag: ta ? 'TEXTAREA' : (td?.querySelector('input') ? 'INPUT' : 'SPAN'),
        len: (ta || td?.querySelector('input'))?.value.length ?? (td?.innerText || '').trim().length,
        full: ta ? ta.scrollHeight === ta.clientHeight : null,
      }
    }),
  }
})
console.log('VERIFY', JSON.stringify(verify, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: OUT + '/round-15-record.png', fullPage: true })
await task.finish({ keep: [] })
