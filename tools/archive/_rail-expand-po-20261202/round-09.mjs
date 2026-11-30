/**
 * round-09.mjs — 用页面自己的 token 直接问后端:多单那几张到底在不在列表里(2026-12-02)
 *
 * round-06/07/08 里「、」一条都没扫到,但库里明明有 4 张多单(SL-2026-11-0003/0004/0005/0010)。
 * 本轮绕开 UI,带 mes_token 直接打 /api/px/queryFormDataList:
 *   ① keyword=SL-2026-11-0010 能不能命中(命中 ⇒ 之前是翻页/列下标读错,是我的取证问题);
 *   ② 空条件取 300 行,数一下带「、」的「采购订单号」有几条(判断列表接口是否把它拆掉了)。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'

async function gotoApp(hash) {
  await page.goto('http://localhost:5173/?mobile=0' + hash, { timeout: 40000 })
  await page.waitForTimeout(3000)
  const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
  if (atLogin) {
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
    await page.waitForTimeout(700)
    const needFactory = await page.evaluate(() => (document.body.innerText || '').includes('请选择登录工厂'))
    if (needFactory) {
      await page.click('.el-select')
      await page.waitForTimeout(700)
      await page.click('.el-select-dropdown__item')
      await page.waitForTimeout(400)
    }
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
      if (btn) btn.click()
    })
    await page.waitForTimeout(5500)
    await page.goto('http://localhost:5173/?mobile=0' + hash, { timeout: 40000 })
    await page.waitForTimeout(3000)
  }
}

await gotoApp('#/panelx/list/QC_RECV')
await page.waitForTimeout(2500)

const token = await page.evaluate(() => localStorage.getItem('mes_token'))
console.log('token 存在 =', !!token)

async function q(body) {
  const res = await page.fetch('/api/px/queryFormDataList', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
    timeout: 30000,
  })
  let json = null
  try { json = JSON.parse(res.body) } catch { /* ignore */ }
  return { status: res.status, json, raw: String(res.body).slice(0, 200) }
}

const byKeyword = await q({ panelCode: 'QC_RECV', keyword: 'SL-2026-11-0010', condition: {}, pageNo: 1, pageSize: 20 })
console.log('=== ① keyword=SL-2026-11-0010 ===')
console.log('status =', byKeyword.status, ' totalSize =', byKeyword.json?.data?.totalSize)
console.log('list(前 5):')
for (const r of (byKeyword.json?.data?.list || []).slice(0, 5)) {
  console.log('   ', r['单号'], '|', r['采购订单号'], '|', r['单据状态'])
}

const big = await q({ panelCode: 'QC_RECV', condition: {}, pageNo: 1, pageSize: 300 })
const rows = big.json?.data?.list || []
const multi = rows.filter((r) => String(r['采购订单号'] || '').includes('、'))
console.log('=== ② 空条件取 300 行 ===')
console.log('status =', big.status, ' totalSize =', big.json?.data?.totalSize, ' 本页 =', rows.length)
console.log('带「、」的行 =', multi.length, multi.map((r) => r['单号'] + ' → ' + r['采购订单号']).join(' | '))
console.log('样例 3 行:', rows.slice(0, 3).map((r) => r['单号'] + ' → ' + r['采购订单号']).join(' | '))

// 直接按单号查那几张多单是否在列表里
const nos = ['SL-2026-11-0003', 'SL-2026-11-0004', 'SL-2026-11-0005', 'SL-2026-11-0010']
for (const no of nos) {
  const hit = rows.find((r) => String(r['单号'] || r['单据编号'] || '') === no)
  console.log(`  ${no} 在列表里 = ${!!hit}` + (hit ? ' → ' + hit['采购订单号'] : ''))
}

await page.screenshot({ path: `${OUT}/round-09-state.png` })
await task.finish({ keep: [] })
