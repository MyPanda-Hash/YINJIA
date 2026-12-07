// round-17: 造数 + 抓保存请求/提示(定位为什么没保存成功)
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

const status0 = await page.evaluate(() => (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').match(/检验数据记录\s*▶\s*(\S+)/)?.[1] || '')
if (status0 !== '草稿') {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '新增')
    if (btn) btn.click()
  })
  await page.waitForTimeout(4500)
}

// 清空旧行
for (let i = 0; i < 12; i++) {
  const removed = await page.evaluate(() => {
    const del = document.querySelector('.qc-rec-sheet .qr-table tbody td.c-op .qr-del')
    if (del) { del.click(); return true }
    return false
  })
  if (!removed) break
  await page.waitForTimeout(250)
}
for (let i = 0; i < ROWS.length; i++) {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.qc-rec-sheet .qr-add')].find((el) => (el.textContent || '').includes('新增检验项'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(250)
}

await page.evaluate((ROWS) => {
  const inst = document.querySelector('.qc-rec-sheet').__vueParentComponent
  const head = inst.props.head
  Object.assign(head, {
    '物料名称': '鑫恒（80-250）', '物料编码': 'YJ-XH-001', '物料批次': '20261203',
    '来料数量': '3000kg', '文件编码': 'YJ-QR-01', '检验依据': 'YJ-Q-03',
    '检验日期': '2026-12-03', '来料日期': '', '检验结论': '合格', '处理意见': '继续使用',
  })
  head.detail.items.forEach((row, i) => {
    const r = ROWS[i]
    if (!r) return
    row['检验项'] = r[0]
    row['检测标准'] = r[1]
    row['检验方法'] = r[2]
    row['结果1'] = ''
    row['单项判定'] = '合格'
  })
  inst.emit && inst.emit('dirty')
  // 抓 XHR
  window.__reqs = []
  const open = XMLHttpRequest.prototype.open
  const send = XMLHttpRequest.prototype.send
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__m = method; this.__u = url
    return open.call(this, method, url, ...rest)
  }
  XMLHttpRequest.prototype.send = function (...args) {
    this.addEventListener('loadend', () => {
      try { window.__reqs.push({ m: this.__m, u: this.__u, s: this.status, r: (this.responseText || '').slice(0, 300) }) } catch (e) {}
    })
    return send.apply(this, args)
  }
}, ROWS)
await page.waitForTimeout(1200)

const btnState = await page.evaluate(() => {
  const m = [...document.querySelectorAll('.approval-side .as-side-btn')]
    .map((el) => ({ t: (el.textContent || '').trim(), cls: el.className }))
    .filter((x) => x.t.includes('保存'))
  return m
})
console.log('saveBtns', JSON.stringify(btnState))

await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '保存')
  if (btn) btn.click()
})
await page.waitForTimeout(6000)

console.log('messages', await page.evaluate(() => [...document.querySelectorAll('.el-message')].map((el) => (el.textContent || '').trim())))
console.log('reqs', await page.evaluate(() => (window.__reqs || []).filter((r) => /save|px|button/i.test(r.u)).slice(-6)))
console.log('errors', await page.evaluate(() => ({
  errCells: document.querySelectorAll('.qc-rec-sheet .is-error, .qc-rec-sheet .el-input__wrapper.is-error').length,
  formErrs: [...document.querySelectorAll('.el-form-item__error')].map((el) => (el.textContent || '').trim()).slice(0, 6),
  box: (document.querySelector('.el-message-box')?.innerText || '').slice(0, 200),
})))
console.log('after', await page.evaluate(() => ({
  status: (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').slice(0, 60),
  no: (document.querySelector('.qr-head-table')?.innerText || '').replace(/\s+/g, ' ').match(/JYSJ[-\w]+/)?.[0] || '',
})))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: OUT + '/round-17-save.png', fullPage: true })
await task.finish({ keep: [] })
